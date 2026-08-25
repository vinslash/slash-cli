/**
 * Source GitHub : seul endroit de la CLI qui fait des I/O réseau.
 *
 * Zéro dépendance : `fetch` native de Node 24 pour l'API GraphQL, `gh auth token`
 * via `node:child_process` pour le jeton. Le fichier produit des `RawPullRequest`
 * (cf. `src/domain/types.ts`) que le domaine consomme sans jamais rappeler le réseau.
 *
 * Le principe qui gouverne tout ce fichier : un outil de veille qui ment est pire
 * qu'un outil absent. On ne renvoie donc jamais une liste tronquée ou amputée en
 * silence — soit la liste est complète, soit on lève une erreur, soit on avertit
 * explicitement sur stderr.
 */

import { execFileSync } from 'node:child_process'

import type { RawPullRequest } from '../domain/types.ts'

// ---------------------------------------------------------------------------
// API publique
// ---------------------------------------------------------------------------

/** Périmètre interrogé : un dépôt précis, ou toute une organisation. */
export type FetchScope =
  | { kind: 'repo'; owner: string; name: string }
  | { kind: 'org'; org: string }

const ENDPOINT = 'https://api.github.com/graphql'
const USER_AGENT = 'slash-cli'

/** Délai maximal d'une requête, coupée par `AbortSignal.timeout`. */
const TIMEOUT_MS = 30_000

/** Nombre total de tentatives par requête (1 essai + 2 reprises). */
const MAX_TENTATIVES = 3

/** Plafond d'attente entre deux tentatives. */
const ATTENTE_MAX_MS = 30_000

/** Taille de page GraphQL (maximum autorisé par GitHub). */
const TAILLE_PAGE = 100

/** Plafond dur de l'API `search` de GitHub : au-delà, les résultats sont perdus. */
const PLAFOND_SEARCH = 1000

// ---------------------------------------------------------------------------
// Jeton
// ---------------------------------------------------------------------------

let jetonMemoise: string | null = null

/**
 * Jeton GitHub, délégué à `gh` — on ne lit jamais `~/.config/gh` à la main et on
 * ne passe jamais par un shell (`execFile`, pas `exec`), pour qu'aucun argument
 * ne puisse être interprété.
 *
 * Mémoïsé : la valeur ne bouge pas pendant la vie du process, et on évite de
 * lancer un sous-process par requête.
 */
export function ghToken(): string {
  if (jetonMemoise !== null) return jetonMemoise

  let sortie: string
  try {
    sortie = execFileSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 10_000,
    })
  } catch (erreur) {
    const cause = erreur as { code?: string; stderr?: string }
    if (cause.code === 'ENOENT') {
      throw new Error(
        "La CLI GitHub `gh` est introuvable. Installe-la (`brew install gh` sur macOS, " +
          '`sudo apt install gh` sur Debian/Ubuntu) puis authentifie-toi avec `gh auth login`.',
      )
    }
    throw new Error(
      "Impossible de récupérer un jeton GitHub : `gh auth token` a échoué. Lance `gh auth login`" +
        ' pour t’authentifier, puis réessaie.',
    )
  }

  const jeton = sortie.trim()
  if (jeton === '') {
    throw new Error(
      '`gh auth token` n’a rien renvoyé : aucune session GitHub active. Lance `gh auth login`.',
    )
  }

  jetonMemoise = jeton
  return jeton
}

/**
 * Remplace le jeton par un masque dans un texte destiné à un humain.
 *
 * Toute chaîne qui part vers stderr ou vers un message d'erreur passe par ici :
 * un jeton recopié dans un log finit dans un presse-papier, un ticket, un chat.
 */
function masquerSecret(texte: string): string {
  const jeton = jetonMemoise
  if (jeton === null || jeton.length < 8) return texte
  return texte.split(jeton).join('***')
}

// ---------------------------------------------------------------------------
// Journalisation
// ---------------------------------------------------------------------------

function avertir(message: string): void {
  process.stderr.write(`slash-cli: attention — ${masquerSecret(message)}\n`)
}

function debug(message: string): void {
  if (process.env.SLASH_DEBUG !== '1') return
  process.stderr.write(`slash-cli[debug] ${masquerSecret(message)}\n`)
}

// ---------------------------------------------------------------------------
// Couche GraphQL
// ---------------------------------------------------------------------------

type ErreurGraphQL = {
  message?: string
  type?: string
  path?: (string | number)[]
}

type ReponseGraphQL<T> = {
  data?: T | null
  errors?: ErreurGraphQL[]
}

/** Erreur classée « on peut réessayer » : rate limit, 5xx, réseau, timeout. */
class ErreurTemporaire extends Error {
  attenteMs: number | null

  constructor(message: string, attenteMs: number | null) {
    super(message)
    this.name = 'ErreurTemporaire'
    this.attenteMs = attenteMs
  }
}

function attendre(ms: number): Promise<void> {
  return new Promise((resoudre) => setTimeout(resoudre, ms))
}

/**
 * Attente avant la prochaine tentative : ce que GitHub demande s'il l'a dit
 * (`retry-after`, ou `x-ratelimit-reset` quand le quota est à zéro), sinon un
 * backoff exponentiel. Toujours borné par `ATTENTE_MAX_MS` — mieux vaut échouer
 * avec un message clair que bloquer la CLI une heure.
 */
function attenteDepuisEntetes(entetes: Headers, tentative: number): number {
  const retryAfter = Number(entetes.get('retry-after'))
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(retryAfter * 1000, ATTENTE_MAX_MS)
  }

  const restant = entetes.get('x-ratelimit-remaining')
  const reset = Number(entetes.get('x-ratelimit-reset'))
  if (restant === '0' && Number.isFinite(reset) && reset > 0) {
    const delta = reset * 1000 - Date.now()
    if (delta > 0) return Math.min(delta, ATTENTE_MAX_MS)
  }

  return Math.min(2 ** tentative * 1000, ATTENTE_MAX_MS)
}

/** Décrit l'état du quota pour un message d'erreur, sans jamais rien inventer. */
function decrireQuota(entetes: Headers): string {
  const restant = entetes.get('x-ratelimit-remaining')
  const reset = Number(entetes.get('x-ratelimit-reset'))
  if (restant === null) return ''
  const quand =
    Number.isFinite(reset) && reset > 0
      ? `, réinitialisé à ${new Date(reset * 1000).toISOString()}`
      : ''
  return ` (quota restant : ${restant}${quand})`
}

/**
 * Une requête GraphQL, une réponse typée. Bas niveau et réutilisable — c'est ce
 * que `doctor` appelle pour vérifier l'accès (`query { viewer { login } }`).
 *
 * Lève sur : 401, erreurs GraphQL autres que `NOT_FOUND`, et épuisement des
 * tentatives. Avertit sur stderr pour les `NOT_FOUND` et les attentes.
 */
export async function graphql<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const corps = JSON.stringify({ query, variables })
  let derniereErreur: Error | null = null

  for (let tentative = 1; tentative <= MAX_TENTATIVES; tentative += 1) {
    try {
      return await requeteUnique<T>(corps, variables)
    } catch (erreur) {
      if (!(erreur instanceof ErreurTemporaire)) throw erreur

      derniereErreur = erreur
      if (tentative === MAX_TENTATIVES) break

      const attenteMs = erreur.attenteMs ?? Math.min(2 ** tentative * 1000, ATTENTE_MAX_MS)
      avertir(
        `${erreur.message} — nouvelle tentative dans ${Math.round(attenteMs / 1000)} s ` +
          `(${tentative}/${MAX_TENTATIVES - 1}).`,
      )
      await attendre(attenteMs)
    }
  }

  throw new Error(
    `Échec de l’appel à l’API GitHub après ${MAX_TENTATIVES} tentatives : ` +
      masquerSecret(derniereErreur?.message ?? 'cause inconnue'),
  )
}

async function requeteUnique<T>(
  corps: string,
  variables: Record<string, unknown>,
): Promise<T> {
  debug(
    `POST ${ENDPOINT} headers=${JSON.stringify({
      authorization: 'Bearer ***',
      'user-agent': USER_AGENT,
      'content-type': 'application/json',
    })} variables=${JSON.stringify(variables)}`,
  )

  let reponse: Response
  try {
    reponse = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${ghToken()}`,
        'user-agent': USER_AGENT,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: corps,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (erreur) {
    // Timeout ou panne réseau : réessayable, la cause est souvent passagère.
    const cause = erreur as { name?: string; message?: string }
    const quoi =
      cause.name === 'TimeoutError' || cause.name === 'AbortError'
        ? `délai de ${TIMEOUT_MS / 1000} s dépassé`
        : `erreur réseau (${cause.message ?? cause.name ?? 'inconnue'})`
    throw new ErreurTemporaire(`Appel à l’API GitHub interrompu : ${quoi}`, null)
  }

  if (reponse.status === 401) {
    // Pas de reprise : réessayer avec le même jeton invalide ne changera rien.
    throw new Error(
      'GitHub a refusé le jeton (401). Il est expiré ou révoqué : relance `gh auth login`,' +
        ' puis vérifie avec `gh auth status`.',
    )
  }

  if (reponse.status === 403 || reponse.status === 429) {
    const detail = decrireQuota(reponse.headers)
    throw new ErreurTemporaire(
      `GitHub limite les appels (HTTP ${reponse.status})${detail}`,
      attenteDepuisEntetes(reponse.headers, 1),
    )
  }

  if (reponse.status >= 500) {
    throw new ErreurTemporaire(
      `GitHub est indisponible (HTTP ${reponse.status})`,
      attenteDepuisEntetes(reponse.headers, 1),
    )
  }

  if (!reponse.ok) {
    const texte = await reponse.text().catch(() => '')
    throw new Error(
      `Réponse inattendue de l’API GitHub (HTTP ${reponse.status}) : ` +
        masquerSecret(texte.slice(0, 500)),
    )
  }

  const brut = await reponse.text()
  let charge: ReponseGraphQL<T>
  try {
    charge = JSON.parse(brut) as ReponseGraphQL<T>
  } catch {
    throw new Error(
      `L’API GitHub a répondu autre chose que du JSON : ${masquerSecret(brut.slice(0, 200))}`,
    )
  }

  // GitHub renvoie régulièrement 200 OK avec un corps `{ data, errors }` partiel.
  // Les ignorer, c'est afficher une liste incomplète en la présentant comme complète.
  if (Array.isArray(charge.errors) && charge.errors.length > 0) {
    const bloquantes = charge.errors.filter((e) => e.type !== 'NOT_FOUND')
    const introuvables = charge.errors.filter((e) => e.type === 'NOT_FOUND')

    for (const e of introuvables) {
      const ou = e.path ? ` (${e.path.join('.')})` : ''
      avertir(`ressource GitHub introuvable${ou} : ${e.message ?? 'sans message'} — ignorée.`)
    }

    if (bloquantes.length > 0) {
      const messages = bloquantes
        .map((e) => (e.type ? `[${e.type}] ${e.message ?? ''}` : (e.message ?? 'erreur sans message')))
        .join(' ; ')

      // Un rate limit peut aussi arriver ici, en 200 : il reste réessayable.
      if (bloquantes.some((e) => e.type === 'RATE_LIMITED')) {
        throw new ErreurTemporaire(`GitHub limite les appels : ${messages}`, null)
      }
      throw new Error(`L’API GitHub a renvoyé des erreurs : ${masquerSecret(messages)}`)
    }
  }

  if (charge.data === null || charge.data === undefined) {
    throw new Error('L’API GitHub a répondu sans données exploitables.')
  }

  return charge.data
}

// ---------------------------------------------------------------------------
// Requêtes
// ---------------------------------------------------------------------------

/**
 * Champs d'une PR : exactement ceux de `RawPullRequest`, ni plus ni moins.
 *
 * `timelineItems` est filtré sur les trois événements dont le domaine a besoin
 * pour dater le début de l'attente (mise en review, demande de review, retour en
 * brouillon) ; `createdAt` n'existant pas sur l'union, il faut un fragment par type.
 */
const FRAGMENT_PR = `
fragment ChampsPR on PullRequest {
  number
  title
  isDraft
  createdAt
  url
  repository { nameWithOwner }
  author { login }
  reviewRequests(first: 20) {
    nodes {
      requestedReviewer {
        __typename
        ... on User { login }
        ... on Team { name }
      }
    }
  }
  reviews(last: 50) {
    nodes {
      state
      submittedAt
      author { login }
    }
  }
  commits(last: 1) {
    nodes { commit { committedDate } }
  }
  timelineItems(
    last: 50
    itemTypes: [REVIEW_REQUESTED_EVENT, READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT]
  ) {
    nodes {
      __typename
      ... on ReviewRequestedEvent { createdAt }
      ... on ReadyForReviewEvent { createdAt }
      ... on ConvertToDraftEvent { createdAt }
    }
  }
}`

const REQUETE_ORG = `
query PRsOuvertesOrg($q: String!, $taille: Int!, $curseur: String) {
  search(query: $q, type: ISSUE, first: $taille, after: $curseur) {
    issueCount
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest { ...ChampsPR } }
  }
}
${FRAGMENT_PR}`

const REQUETE_REPO = `
query PRsOuvertesRepo($owner: String!, $name: String!, $taille: Int!, $curseur: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: $taille, after: $curseur, orderBy: { field: CREATED_AT, direction: ASC }) {
      pageInfo { hasNextPage endCursor }
      nodes { ...ChampsPR }
    }
  }
}
${FRAGMENT_PR}`

type PageInfo = { hasNextPage: boolean; endCursor: string | null }

type ReponseOrg = {
  search: {
    issueCount: number
    pageInfo: PageInfo
    // `search(type: ISSUE)` peut renvoyer des Issue : elles arrivent en objet vide.
    nodes: (RawPullRequest | Record<string, never> | null)[]
  }
}

type ReponseRepo = {
  repository: {
    pullRequests: { pageInfo: PageInfo; nodes: (RawPullRequest | null)[] }
  } | null
}

/**
 * Toutes les PR ouvertes et non brouillon du périmètre demandé.
 *
 * Pagination complète : on ne s'arrête jamais à la première page, sinon la veille
 * rate exactement ce qu'elle est censée voir. Le résultat ne contient aucune PR
 * `isDraft: true`, quel que soit le périmètre.
 */
export async function fetchOpenPullRequests(scope: FetchScope): Promise<RawPullRequest[]> {
  const prs = scope.kind === 'org' ? await recupererOrg(scope.org) : await recupererRepo(scope)

  // Filet de sécurité : le filtrage brouillon est aussi fait côté requête pour l'org,
  // mais c'est ici qu'on garantit l'invariant annoncé au domaine.
  const retenues = prs.filter((pr) => pr.isDraft !== true)

  // `search` peut renvoyer deux fois la même PR si l'org bouge entre deux pages.
  const vues = new Set<string>()
  const uniques: RawPullRequest[] = []
  for (const pr of retenues) {
    const cle = `${pr.repository?.nameWithOwner ?? '?'}#${pr.number}`
    if (vues.has(cle)) continue
    vues.add(cle)
    uniques.push(pr)
  }

  return uniques
}

async function recupererOrg(org: string): Promise<RawPullRequest[]> {
  // `draft:false` et `archived:false` filtrent côté GitHub : moins de pages à
  // parcourir, et pas besoin de demander `isArchived` en plus du contrat de données.
  const q = `org:${org} is:pr is:open draft:false archived:false`
  const collectees: RawPullRequest[] = []
  let curseur: string | null = null
  let plafondSignale = false

  for (;;) {
    const data: ReponseOrg = await graphql<ReponseOrg>(REQUETE_ORG, {
      q,
      taille: TAILLE_PAGE,
      curseur,
    })

    if (!plafondSignale && data.search.issueCount > PLAFOND_SEARCH) {
      // On préfère un avertissement bruyant à une liste tronquée qui a l'air complète.
      avertir(
        `l’org ${org} a ${data.search.issueCount} PR ouvertes, or l’API de recherche GitHub ` +
          `plafonne à ${PLAFOND_SEARCH} résultats : la liste sera incomplète. ` +
          'Interroge les dépôts un par un (périmètre `repo`) pour une vue exhaustive.',
      )
      plafondSignale = true
    }

    for (const noeud of data.search.nodes) {
      if (noeud !== null && typeof (noeud as RawPullRequest).number === 'number') {
        collectees.push(noeud as RawPullRequest)
      }
    }

    if (!data.search.pageInfo.hasNextPage) break
    curseur = data.search.pageInfo.endCursor
    if (curseur === null) break
  }

  return collectees
}

async function recupererRepo(scope: {
  owner: string
  name: string
}): Promise<RawPullRequest[]> {
  const collectees: RawPullRequest[] = []
  let curseur: string | null = null

  for (;;) {
    const data: ReponseRepo = await graphql<ReponseRepo>(REQUETE_REPO, {
      owner: scope.owner,
      name: scope.name,
      taille: TAILLE_PAGE,
      curseur,
    })

    if (data.repository === null) {
      throw new Error(
        `Le dépôt ${scope.owner}/${scope.name} est introuvable ou inaccessible avec ce jeton.` +
          ' Vérifie le nom, et que le jeton a la portée `repo` (`gh auth status`).',
      )
    }

    const page = data.repository.pullRequests
    for (const noeud of page.nodes) {
      if (noeud !== null) collectees.push(noeud)
    }

    if (!page.pageInfo.hasNextPage) break
    curseur = page.pageInfo.endCursor
    if (curseur === null) break
  }

  return collectees
}
