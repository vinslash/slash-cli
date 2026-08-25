/**
 * `slash pr stale` — les pull requests qui attendent une relecture au-delà d'un seuil.
 *
 * Répond à la mission n° 4 du 🪂 Goal volant : « checker les PR : venir en soutien
 * sur les reviews des autres développeurs qui prennent plus de 24 h », et à son
 * attendu de fin de cycle « aucune PR bloquée plus de 24 h faute de relecteur ».
 *
 * Ce module ne fait que du câblage : la source (`sources/github.ts`) ramène les
 * données brutes, le domaine (`domain/reviewWait.ts`) les qualifie, la sortie
 * (`output/`) les rend. La règle métier n'est PAS ici — et ne doit pas y venir,
 * sinon elle cesse d'être testable.
 *
 * `collecterRetards` est exportée pour que les vues de rôle l'agrègent au lieu
 * de la réimplémenter (cf. `commands/role/volant.ts`).
 */

import type { CommandContext } from '../../cli.ts'
import type { Config } from '../../config/load.ts'
import type { StalePullRequest } from '../../domain/types.ts'
import { selectStale } from '../../domain/reviewWait.ts'
import { fetchOpenPullRequests, graphql } from '../../sources/github.ts'
import type { FetchScope } from '../../sources/github.ts'
import { couleur, formatHours, linksEnabled, renderTable } from '../../output/table.ts'
import type { Column } from '../../output/table.ts'
import { info, printJson, printLine } from '../../output/json.ts'

export type Retards = {
  /** PR dont des relecteurs sont sollicités mais qui n'ont pas été relues. */
  waiting: StalePullRequest[]
  /** PR sans aucun relecteur sollicité : une assignation manque. */
  orphan: StalePullRequest[]
  /** Libellé du périmètre scanné, à afficher pour lever toute ambiguïté. */
  perimetre: string
  /** Nombre de PR ouvertes examinées, tous verdicts confondus. */
  examinees: number
  seuilHeures: number
}

/** Périmètre effectif : le repo par défaut, ou toute l'organisation avec `--all`. */
function scopeDe(config: Config): FetchScope {
  return config.allRepos
    ? { kind: 'org', org: config.org }
    : { kind: 'repo', owner: config.org, name: config.defaultRepo }
}

function libelleScope(scope: FetchScope): string {
  return scope.kind === 'org'
    ? `toute l’organisation ${scope.org}`
    : `${scope.owner}/${scope.name}`
}

/**
 * Résout `@me` vers le compte authentifié. C'est le seul endroit de la commande
 * qui a besoin de savoir qui est l'utilisateur.
 */
async function resoudreRelecteur(brut: string): Promise<string> {
  if (brut !== '@me') return brut.replace(/^@/, '')
  const reponse = await graphql<{ viewer: { login: string } }>(
    'query { viewer { login } }',
  )
  return reponse.viewer.login
}

/**
 * Collecte les retards de relecture sur le périmètre donné.
 *
 * @param reviewerBrut login à filtrer, `@me` accepté ; `undefined` pour ne pas filtrer
 */
export async function collecterRetards(
  config: Config,
  reviewerBrut?: string,
): Promise<Retards> {
  const scope = scopeDe(config)
  const reviewer =
    reviewerBrut === undefined ? undefined : await resoudreRelecteur(reviewerBrut)

  const brutes = await fetchOpenPullRequests(scope)
  const retenues = selectStale(brutes, {
    hours: config.staleHours,
    now: new Date(),
    reviewer,
  })

  return {
    waiting: retenues.filter((p) => p.status === 'waiting'),
    orphan: retenues.filter((p) => p.status === 'orphan'),
    perimetre: libelleScope(scope),
    examinees: brutes.length,
    seuilHeures: config.staleHours,
  }
}

/**
 * Colore l'attente selon sa gravité. Les seuils sont relatifs au seuil demandé :
 * au double, l'attente n'est plus un oubli, c'est un blocage.
 */
function couleurAttente(seuil: number) {
  return (texte: string, ligne: StalePullRequest): string => {
    if (ligne.hours >= seuil * 2) return couleur.red(texte)
    return couleur.yellow(texte)
  }
}

function colonnes(seuil: number): Column<StalePullRequest>[] {
  return [
    {
      header: 'PR',
      value: (p) => `${p.repo.split('/')[1]}#${p.number}`,
      maxWidth: 26,
      // Cellule cliquable : c'est le geste naturel depuis cette liste, dont le
      // seul but est d'aller relancer la review.
      link: (p) => p.url,
    },
    {
      header: 'Attente',
      value: (p) => formatHours(p.hours),
      align: 'right',
      color: couleurAttente(seuil),
    },
    { header: 'Auteur', value: (p) => p.author, maxWidth: 20 },
    {
      header: 'Relecteurs',
      value: (p) => p.pendingReviewers.join(', ') || '—',
      maxWidth: 28,
    },
    { header: 'Titre', value: (p) => p.title, maxWidth: 52 },
  ]
}

/**
 * Auteurs automatiques connus. Sert uniquement à l'affichage : une PR d'automate
 * sans relecteur n'est pas un oubli d'assignation mais un fonctionnement normal,
 * et elle relève de la passe Dependabot groupée du dev Plateforme, pas du volant.
 *
 * Volontairement hors du domaine : c'est une heuristique sur des noms de comptes,
 * pas une règle métier. Si elle se trompe, une PR apparaît dans la mauvaise
 * rubrique — jamais elle ne disparaît.
 */
const AUTOMATES = ['dependabot', 'renovate', 'github-actions', 'snyk-bot']

function estAutomate(login: string): boolean {
  const l = login.toLowerCase().replace(/\[bot\]$/, '')
  return AUTOMATES.includes(l)
}

export type AffichageOptions = {
  /** Titre du volet, quand la sortie est encapsulée dans une vue de rôle. */
  titreVolet?: string
  /**
   * Condense les PR d'automates sans relecteur en une seule ligne. Utile dans une
   * vue de rôle, où douze bumps de dépendances noieraient le reste.
   */
  condenserAutomates?: boolean
}

/** Rendu humain. Le périmètre est toujours nommé : un résultat vide doit être interprétable. */
export function afficherRetards(r: Retards, opts: AffichageOptions = {}): void {
  if (opts.titreVolet !== undefined) {
    printLine(couleur.bold(opts.titreVolet))
    printLine()
  }

  printLine(
    couleur.dim(
      `Périmètre : ${r.perimetre} · ${r.examinees} PR ouvertes examinées · ` +
        `seuil ${formatHours(r.seuilHeures)}`,
    ),
  )
  printLine()

  if (r.waiting.length === 0) {
    printLine(
      couleur.green('✓') +
        ` Aucune PR en attente de relecture au-delà de ${formatHours(r.seuilHeures)}.`,
    )
  } else {
    printLine(
      couleur.bold(
        `${r.waiting.length} PR en attente de relecture depuis plus de ` +
          `${formatHours(r.seuilHeures)}`,
      ),
    )
    printLine(renderTable(colonnes(r.seuilHeures), r.waiting))
    // La colonne PR est cliquable quand le terminal gère OSC 8 ; lister les URL
    // en dessous serait alors du doublon. Sinon — sortie redirigée, `NO_COLOR` —
    // on les écrit, sans quoi l'information serait perdue.
    if (!linksEnabled()) {
      printLine()
      printLine(couleur.dim('  ' + r.waiting.map((p) => p.url).join('\n  ')))
    }
  }

  // Les orphelines sont une catégorie à part : elles n'appellent pas une relance
  // mais une assignation. C'est aussi ce qui garde les montées de version
  // automatiques hors de la liste ci-dessus.
  if (r.orphan.length === 0) return

  const automates = r.orphan.filter((p) => estAutomate(p.author))
  const humaines = r.orphan.filter((p) => !estAutomate(p.author))
  const detaillees = opts.condenserAutomates ? humaines : r.orphan

  if (detaillees.length > 0) {
    printLine()
    printLine(
      couleur.bold(`${detaillees.length} PR sans aucun relecteur sollicité`) +
        couleur.dim(' — à assigner, pas à relancer'),
    )
    printLine(renderTable(colonnes(r.seuilHeures), detaillees))
  }

  if (opts.condenserAutomates && automates.length > 0) {
    printLine()
    printLine(
      couleur.dim(
        `  + ${automates.length} montées de version automatiques sans relecteur ` +
          `(dependabot et assimilés) — elles relèvent de la passe groupée du dev ` +
          `Plateforme. Détail : slash pr stale`,
      ),
    )
  }
}

export async function run(ctx: CommandContext): Promise<number> {
  const reviewer = ctx.flags.get('reviewer')
  const r = await collecterRetards(
    ctx.config,
    typeof reviewer === 'string' ? reviewer : undefined,
  )

  if (ctx.json) {
    // Les deux catégories dans un seul tableau : `status` les distingue, et le
    // consommateur filtre comme il veut.
    printJson([...r.waiting, ...r.orphan])
    info(
      `Périmètre : ${r.perimetre} · ${r.examinees} PR examinées · ` +
        `${r.waiting.length} en attente, ${r.orphan.length} sans relecteur`,
    )
    return 0
  }

  afficherRetards(r)

  // Trouver des PR en retard n'est pas une erreur d'exécution : le code de sortie
  // reste 0. Voir la question ouverte du design à ce sujet.
  return 0
}
