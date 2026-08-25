/**
 * Chargement de la configuration.
 *
 * Quatre couches, de la moins à la plus prioritaire :
 *   1. les défauts codés ici ;
 *   2. `slash.config.json` à la racine du dépôt — la config d'ÉQUIPE, versionnée ;
 *   3. `$XDG_CONFIG_HOME/slash-cli/config.json` (sinon `~/.config/slash-cli/config.json`)
 *      — les préférences PERSONNELLES, hors dépôt ;
 *   4. les variables d'environnement `SLASH_*`.
 *
 * La cinquième couche — les flags de la ligne de commande — est fusionnée par
 * l'appelant (`src/cli.ts`), pas ici : ce module ne connaît rien à l'argv.
 *
 * Parti pris : un fichier absent n'est pas une erreur, mais un fichier présent et
 * fautif en est une, et le message nomme le fichier ET la clé. Une config
 * silencieusement ignorée produirait un résultat faux, ce qui est pire qu'un arrêt.
 */

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type Config = {
  /** Organisation GitHub scannée. */
  org: string
  /** Repo scanné quand ni `--repo` ni `--all` ne sont donnés. */
  defaultRepo: string
  /** Seuil d'attente de review, en heures. */
  staleHours: number
  /** Équivalent d'un `--all` permanent. */
  allRepos: boolean
  /** Nom de projet -> repos concernés, pour la vue du reviewer attitré. */
  projects: Record<string, string[]>
}

const CONFIG_KEYS = ['org', 'defaultRepo', 'staleHours', 'allRepos', 'projects'] as const

function defaults(): Config {
  return {
    org: 'slash-interim',
    defaultRepo: 'slash-interim',
    staleHours: 24,
    allRepos: false,
    projects: {},
  }
}

/** Fichiers réellement lus lors du dernier `loadConfig()`. */
let sourcesLues: string[] = []

/**
 * Fichiers de configuration effectivement chargés, dans l'ordre d'application.
 * `slash doctor` s'en sert pour montrer d'où viennent les valeurs.
 */
export function configSources(): string[] {
  return [...sourcesLues]
}

/** Racine du dépôt slash-cli, déduite de l'emplacement de ce module. */
export function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
}

/** Chemin de la config d'équipe (versionnée). */
export function teamConfigPath(): string {
  return join(repoRoot(), 'slash.config.json')
}

/** Chemin de la config personnelle, en respectant XDG. */
export function userConfigPath(): string {
  const xdg = process.env['XDG_CONFIG_HOME']
  const base = xdg && xdg.trim() !== '' ? xdg : join(homedir(), '.config')
  return join(base, 'slash-cli', 'config.json')
}

/** Les emplacements consultés, qu'ils existent ou non (pour `doctor`). */
export function configCandidates(): string[] {
  return [teamConfigPath(), userConfigPath()]
}

/**
 * Construit la configuration effective. Lève une `Error` au message français si
 * un fichier ou une variable d'environnement est fautif.
 */
export function loadConfig(): Config {
  const config = defaults()
  sourcesLues = []

  for (const chemin of configCandidates()) {
    const data = readJsonFile(chemin)
    if (data === null) continue
    mergeObject(config, data, `le fichier ${chemin}`)
    sourcesLues.push(chemin)
  }

  mergeEnv(config)
  return config
}

// ---------------------------------------------------------------------------
// Lecture des fichiers
// ---------------------------------------------------------------------------

/** Retourne `null` si le fichier n'existe pas, lève sinon en cas de souci. */
function readJsonFile(chemin: string): Record<string, unknown> | null {
  let brut: string
  try {
    brut = readFileSync(chemin, 'utf8')
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'ENOENT' || code === 'ENOTDIR') return null
    throw new Error(
      `Configuration illisible : ${chemin}\n  ${(err as Error).message}\n` +
        `  Corrige les droits du fichier, ou supprime-le pour revenir aux valeurs par défaut.`,
    )
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(brut)
  } catch (err) {
    throw new Error(
      `Configuration mal formée (JSON invalide) : ${chemin}\n  ${(err as Error).message}`,
    )
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(
      `Configuration invalide : ${chemin}\n  le fichier doit contenir un objet JSON, ` +
        `par exemple { "staleHours": 24 }.`,
    )
  }

  return parsed as Record<string, unknown>
}

// ---------------------------------------------------------------------------
// Fusion et validation
// ---------------------------------------------------------------------------

function mergeObject(cible: Config, data: Record<string, unknown>, source: string): void {
  for (const [cle, valeur] of Object.entries(data)) {
    switch (cle) {
      case 'org':
        cible.org = attendString(valeur, cle, source)
        break
      case 'defaultRepo':
        cible.defaultRepo = attendString(valeur, cle, source)
        break
      case 'staleHours':
        cible.staleHours = attendNombrePositif(valeur, cle, source)
        break
      case 'allRepos':
        cible.allRepos = attendBooleen(valeur, cle, source)
        break
      case 'projects':
        cible.projects = attendProjets(valeur, cle, source)
        break
      default:
        // Une clé inconnue est presque toujours une faute de frappe : mieux vaut
        // crier que de laisser croire qu'un réglage est pris en compte.
        throw new Error(
          `Clé de configuration inconnue « ${cle} » dans ${source}.\n` +
            `  Clés acceptées : ${CONFIG_KEYS.join(', ')}.`,
        )
    }
  }
}

function attendString(valeur: unknown, cle: string, source: string): string {
  if (typeof valeur !== 'string' || valeur.trim() === '') {
    throw new Error(
      `Valeur invalide pour « ${cle} » dans ${source} : ` +
        `une chaîne non vide est attendue (trouvé : ${decrit(valeur)}).`,
    )
  }
  return valeur
}

function attendNombrePositif(valeur: unknown, cle: string, source: string): number {
  if (typeof valeur !== 'number' || !Number.isFinite(valeur) || valeur <= 0) {
    throw new Error(
      `Valeur invalide pour « ${cle} » dans ${source} : ` +
        `un nombre strictement positif est attendu (trouvé : ${decrit(valeur)}).`,
    )
  }
  return valeur
}

function attendBooleen(valeur: unknown, cle: string, source: string): boolean {
  if (typeof valeur !== 'boolean') {
    throw new Error(
      `Valeur invalide pour « ${cle} » dans ${source} : ` +
        `true ou false est attendu (trouvé : ${decrit(valeur)}).`,
    )
  }
  return valeur
}

function attendProjets(
  valeur: unknown,
  cle: string,
  source: string,
): Record<string, string[]> {
  if (valeur === null || typeof valeur !== 'object' || Array.isArray(valeur)) {
    throw new Error(
      `Valeur invalide pour « ${cle} » dans ${source} : ` +
        `un objet « nom de projet » -> liste de repos est attendu ` +
        `(trouvé : ${decrit(valeur)}).`,
    )
  }

  const resultat: Record<string, string[]> = {}
  for (const [projet, repos] of Object.entries(valeur as Record<string, unknown>)) {
    if (!Array.isArray(repos) || repos.some((r) => typeof r !== 'string' || r.trim() === '')) {
      throw new Error(
        `Valeur invalide pour « ${cle}.${projet} » dans ${source} : ` +
          `un tableau de noms de repos est attendu, ex. ["slash-interim", "slash-web"].`,
      )
    }
    resultat[projet] = repos as string[]
  }
  return resultat
}

/** Décrit une valeur fautive sans la déverser en entier dans le message. */
function decrit(valeur: unknown): string {
  if (valeur === null) return 'null'
  if (Array.isArray(valeur)) return 'un tableau'
  const t = typeof valeur
  if (t === 'object') return 'un objet'
  if (t === 'string') return `la chaîne "${String(valeur).slice(0, 40)}"`
  return `${String(valeur)} (${t})`
}

// ---------------------------------------------------------------------------
// Variables d'environnement
// ---------------------------------------------------------------------------

function mergeEnv(cible: Config): void {
  lireEnvString('SLASH_ORG', (v) => {
    cible.org = v
  })
  lireEnvString('SLASH_DEFAULT_REPO', (v) => {
    cible.defaultRepo = v
  })

  const heures = process.env['SLASH_STALE_HOURS']
  if (heures !== undefined && heures.trim() !== '') {
    const n = Number(heures)
    if (!Number.isFinite(n) || n <= 0) {
      throw new Error(
        `Valeur invalide pour la variable d'environnement SLASH_STALE_HOURS : ` +
          `un nombre strictement positif est attendu (trouvé : « ${heures} »).`,
      )
    }
    cible.staleHours = n
  }

  const tous = process.env['SLASH_ALL_REPOS']
  if (tous !== undefined && tous.trim() !== '') {
    cible.allRepos = enBooleen(tous, 'SLASH_ALL_REPOS')
  }

  const projets = process.env['SLASH_PROJECTS']
  if (projets !== undefined && projets.trim() !== '') {
    let parsed: unknown
    try {
      parsed = JSON.parse(projets)
    } catch (err) {
      throw new Error(
        `Valeur invalide pour la variable d'environnement SLASH_PROJECTS : ` +
          `du JSON est attendu.\n  ${(err as Error).message}`,
      )
    }
    cible.projects = attendProjets(
      parsed,
      'projects',
      "la variable d'environnement SLASH_PROJECTS",
    )
  }
}

function lireEnvString(nom: string, appliquer: (valeur: string) => void): void {
  const valeur = process.env[nom]
  if (valeur === undefined || valeur.trim() === '') return
  appliquer(valeur)
}

function enBooleen(valeur: string, nom: string): boolean {
  const v = valeur.trim().toLowerCase()
  if (v === '1' || v === 'true' || v === 'yes' || v === 'oui') return true
  if (v === '0' || v === 'false' || v === 'no' || v === 'non') return false
  throw new Error(
    `Valeur invalide pour la variable d'environnement ${nom} : ` +
      `« true » ou « false » est attendu (trouvé : « ${valeur} »).`,
  )
}
