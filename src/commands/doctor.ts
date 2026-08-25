/**
 * `slash doctor` — diagnostic de l'installation.
 *
 * Objectif : qu'un dev de l'équipe qui vient de cloner le dépôt sache en une
 * commande ce qui lui manque ET quoi taper pour le régler. Chaque ligne porte un
 * statut (✓ / ✗ / ⚠) et, quand ça cloche, la commande exacte à lancer.
 *
 * `gh` est appelé via `execFileSync` avec un tableau d'arguments : jamais de
 * chaîne passée à un shell, donc rien à échapper et pas d'injection possible.
 */

import { execFileSync } from 'node:child_process'
import { configCandidates, configSources } from '../config/load.ts'
import type { CommandContext } from '../cli.ts'
import { couleur } from '../output/table.ts'
import { printJson, printLine } from '../output/json.ts'

type Statut = 'ok' | 'ko' | 'warn'

type Verification = {
  /** Libellé court, affiché en première colonne. */
  nom: string
  statut: Statut
  detail: string
  /** Quoi faire quand ça cloche. */
  conseil?: string
}

const SCOPES_REQUIS = ['repo', 'read:org']

export async function run(ctx: CommandContext): Promise<number> {
  const verifications: Verification[] = []

  verifications.push(verifierNode())
  verifications.push(verifierTypeStripping())

  const versionGh = verifierGh()
  verifications.push(versionGh)

  let token: string | undefined
  if (versionGh.statut === 'ok') {
    const auth = verifierAuth()
    verifications.push(auth.verification)
    token = auth.token
    verifications.push(verifierScopes())
  }

  verifications.push(...verifierConfig(ctx))

  if (token !== undefined) {
    verifications.push(await verifierApi(token))
  } else {
    verifications.push({
      nom: 'API GitHub',
      statut: 'ko',
      detail: 'non testée : aucun jeton disponible',
      conseil: 'gh auth login',
    })
  }

  const enEchec = verifications.some((v) => v.statut === 'ko')

  if (ctx.json) {
    printJson({
      ok: !enEchec,
      checks: verifications.map((v) => ({
        name: v.nom,
        status: v.statut,
        detail: v.detail,
        ...(v.conseil !== undefined ? { advice: v.conseil } : {}),
      })),
    })
    return enEchec ? 1 : 0
  }

  afficher(verifications, enEchec)
  return enEchec ? 1 : 0
}

// ---------------------------------------------------------------------------
// Rendu
// ---------------------------------------------------------------------------

function symbole(statut: Statut): string {
  if (statut === 'ok') return couleur.green('✓')
  if (statut === 'ko') return couleur.red('✗')
  return couleur.yellow('⚠')
}

function afficher(verifications: Verification[], enEchec: boolean): void {
  printLine(couleur.bold('slash doctor'))
  printLine()

  const largeur = Math.max(...verifications.map((v) => v.nom.length))
  for (const v of verifications) {
    printLine(`  ${symbole(v.statut)} ${v.nom.padEnd(largeur)}  ${v.detail}`)
    if (v.conseil !== undefined && v.statut !== 'ok') {
      printLine(`    ${' '.repeat(largeur)}  ${couleur.dim(`→ ${v.conseil}`)}`)
    }
  }

  printLine()
  printLine(
    enEchec
      ? couleur.red('Au moins un point bloquant : slash ne fonctionnera pas correctement.')
      : couleur.green('Tout est en place.'),
  )
}

// ---------------------------------------------------------------------------
// Node
// ---------------------------------------------------------------------------

function verifierNode(): Verification {
  const version = process.versions.node
  const majeure = Number(version.split('.')[0])
  if (majeure >= 24) {
    return { nom: 'Node', statut: 'ok', detail: `v${version} (24 minimum)` }
  }
  return {
    nom: 'Node',
    statut: 'ko',
    detail: `v${version} — trop ancien, Node 24 minimum`,
    conseil: 'brew upgrade node (macOS) ou nvm install 24',
  }
}

function verifierTypeStripping(): Verification {
  // Le seul fait d'exécuter ce fichier .ts prouve que le stripping fonctionne ;
  // `process.features.typescript` précise le mode quand il est exposé.
  const features = (process as unknown as { features?: { typescript?: string | false } }).features
  const mode = features?.typescript
  const detail =
    mode === undefined || mode === false
      ? 'les fichiers .ts s’exécutent sans build'
      : `les fichiers .ts s’exécutent sans build (mode « ${mode} »)`
  return { nom: 'TypeScript natif', statut: 'ok', detail }
}

// ---------------------------------------------------------------------------
// gh
// ---------------------------------------------------------------------------

type Sortie = { ok: boolean; stdout: string; stderr: string }

function lancerGh(args: string[]): Sortie {
  try {
    const stdout = execFileSync('gh', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15_000,
    })
    return { ok: true, stdout, stderr: '' }
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string }
    return { ok: false, stdout: e.stdout ?? '', stderr: e.stderr ?? e.message ?? '' }
  }
}

function verifierGh(): Verification {
  const res = lancerGh(['--version'])
  if (!res.ok) {
    return {
      nom: 'gh',
      statut: 'ko',
      detail: 'absent du PATH — slash délègue l’authentification à gh',
      conseil: 'brew install gh (macOS) ou https://cli.github.com',
    }
  }
  const premiere = res.stdout.split('\n')[0]?.trim() ?? 'version inconnue'
  return { nom: 'gh', statut: 'ok', detail: premiere }
}

function verifierAuth(): { verification: Verification; token?: string } {
  const res = lancerGh(['auth', 'token'])
  const token = res.stdout.trim()
  if (!res.ok || token === '') {
    return {
      verification: {
        nom: 'gh authentifié',
        statut: 'ko',
        detail: 'aucun jeton disponible',
        conseil: 'gh auth login',
      },
    }
  }
  return {
    verification: {
      nom: 'gh authentifié',
      statut: 'ok',
      detail: `jeton récupéré via gh auth token (${token.length} caractères)`,
    },
    token,
  }
}

function verifierScopes(): Verification {
  const res = lancerGh(['auth', 'status'])
  const texte = `${res.stdout}\n${res.stderr}`
  const ligne = texte.split('\n').find((l) => l.toLowerCase().includes('token scopes'))

  if (ligne === undefined) {
    return {
      nom: 'Scopes du jeton',
      statut: 'warn',
      detail: 'non déterminés (gh auth status ne les expose pas ici)',
      conseil: `vérifie à la main que le jeton porte : ${SCOPES_REQUIS.join(', ')}`,
    }
  }

  const scopes = [...ligne.matchAll(/'([^']+)'/g)].map((m) => m[1] as string)
  if (scopes.length === 0) {
    return {
      nom: 'Scopes du jeton',
      statut: 'warn',
      detail: ligne.trim(),
    }
  }

  const manquants = SCOPES_REQUIS.filter((requis) => !scopes.includes(requis))
  if (manquants.length > 0) {
    return {
      nom: 'Scopes du jeton',
      statut: 'warn',
      detail: `${scopes.join(', ')} — manque : ${manquants.join(', ')}`,
      conseil: `gh auth refresh -s ${manquants.join(',')}`,
    }
  }
  return { nom: 'Scopes du jeton', statut: 'ok', detail: scopes.join(', ') }
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

function verifierConfig(ctx: CommandContext): Verification[] {
  const chargees = configSources()
  const verifications: Verification[] = []

  if (chargees.length === 0) {
    verifications.push({
      nom: 'Config',
      statut: 'warn',
      detail: 'aucun fichier de configuration — les valeurs par défaut s’appliquent',
      conseil: `emplacements consultés : ${configCandidates().join(', ')}`,
    })
  } else {
    verifications.push({
      nom: 'Config',
      statut: 'ok',
      detail: chargees.join(', '),
    })
  }

  const c = ctx.config
  verifications.push({
    nom: 'Valeurs effectives',
    statut: 'ok',
    detail:
      `org=${c.org} defaultRepo=${c.defaultRepo} staleHours=${c.staleHours} ` +
      `allRepos=${c.allRepos} projects=${Object.keys(c.projects).length}`,
  })

  return verifications
}

// ---------------------------------------------------------------------------
// API GitHub
// ---------------------------------------------------------------------------

async function verifierApi(token: string): Promise<Verification> {
  try {
    const reponse = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        authorization: `bearer ${token}`,
        'content-type': 'application/json',
        'user-agent': 'slash-cli',
      },
      body: JSON.stringify({ query: '{ viewer { login } }' }),
      signal: AbortSignal.timeout(15_000),
    })

    if (reponse.status === 401) {
      return {
        nom: 'API GitHub',
        statut: 'ko',
        detail: 'jeton refusé (401)',
        conseil: 'gh auth login',
      }
    }
    if (!reponse.ok) {
      return {
        nom: 'API GitHub',
        statut: 'ko',
        detail: `réponse HTTP ${reponse.status} ${reponse.statusText}`,
      }
    }

    const corps = (await reponse.json()) as {
      data?: { viewer?: { login?: string } }
      errors?: { message?: string }[]
    }

    if (corps.errors && corps.errors.length > 0) {
      return {
        nom: 'API GitHub',
        statut: 'ko',
        detail: `GraphQL : ${corps.errors.map((e) => e.message ?? '?').join(' ; ')}`,
      }
    }

    const login = corps.data?.viewer?.login
    if (login === undefined) {
      return { nom: 'API GitHub', statut: 'ko', detail: 'réponse inattendue (login absent)' }
    }
    return { nom: 'API GitHub', statut: 'ok', detail: `connecté en tant que ${login}` }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      nom: 'API GitHub',
      statut: 'ko',
      detail: `requête impossible : ${message}`,
      conseil: 'vérifie ta connexion réseau ou ton proxy',
    }
  }
}
