/**
 * Dispatcher de la CLI slash.
 *
 * Deux idées structurent ce fichier, et une seule mérite d'être défendue :
 * l'arborescence des commandes est une TABLE DÉCLARATIVE (`COMMANDS`). Ajouter
 * une commande, c'est ajouter une entrée : l'aide, la validation des flags et le
 * routage en découlent. Rien n'est écrit deux fois, donc rien ne peut diverger.
 *
 * Le reste est un parseur d'arguments maison : pas de framework, donc pas de
 * dépendance, et un contrôle total sur le point qui compte — une flag inconnue
 * est une ERREUR. `--hour 24` au lieu de `--hours 24` doit crier, jamais produire
 * une liste silencieusement fausse.
 *
 * Codes de sortie : 0 succès, 1 erreur d'exécution, 2 erreur d'usage.
 */

import { loadConfig } from './config/load.ts'
import type { Config } from './config/load.ts'
import { couleur } from './output/table.ts'
import { error, info, printLine } from './output/json.ts'

// ---------------------------------------------------------------------------
// Contrat des modules de commande
// ---------------------------------------------------------------------------

export type FlagValue = string | boolean

export type CommandContext = {
  flags: Map<string, FlagValue>
  positionals: string[]
  config: Config
  json: boolean
  debug: boolean
}

export type CommandModule = {
  run: (ctx: CommandContext) => Promise<number>
}

/** Erreur d'usage : mauvaise invocation, pas panne d'exécution. Sort en 2. */
export class UsageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UsageError'
  }
}

// ---------------------------------------------------------------------------
// Table déclarative des commandes
// ---------------------------------------------------------------------------

type FlagSpec = {
  kind: 'boolean' | 'string'
  help: string
  /** Nom du paramètre affiché dans l'aide, ex. `--repo <nom>`. */
  placeholder?: string
}

type CommandNode = {
  help: string
  /** Chemin d'import paresseux du module qui exécute la commande. */
  module?: string
  /** Arguments positionnels attendus, pour la ligne d'usage. */
  args?: string
  flags?: Record<string, FlagSpec>
  children?: Record<string, CommandNode>
}

const GLOBAL_FLAGS: Record<string, FlagSpec> = {
  json: { kind: 'boolean', help: 'Sortie JSON sur stdout (le reste part sur stderr)' },
  debug: { kind: 'boolean', help: 'Affiche la stack trace en cas d’erreur' },
  help: { kind: 'boolean', help: 'Affiche cette aide' },
}

const HOURS_FLAG: FlagSpec = {
  kind: 'string',
  help: 'Seuil d’attente en heures (défaut : config staleHours)',
  placeholder: 'n',
}
const REPO_FLAG: FlagSpec = {
  kind: 'string',
  help: 'Repo à scanner (défaut : config defaultRepo)',
  placeholder: 'nom',
}
const ALL_FLAG: FlagSpec = {
  kind: 'boolean',
  help: 'Scanne tous les repos de l’organisation',
}
const REVIEWER_FLAG: FlagSpec = {
  kind: 'string',
  help: 'Ne garde que les PR dont ce login est relecteur sollicité (@me accepté)',
  placeholder: 'login',
}

const COMMANDS: CommandNode = {
  help: 'Outillage des rôles de cycle de l’équipe dev slash-interim.',
  children: {
    pr: {
      help: 'Pull requests : retards de review, PR sans relecteur',
      children: {
        stale: {
          help: 'PR en attente de review depuis plus de N heures',
          module: './commands/pr/stale.ts',
          flags: {
            repo: REPO_FLAG,
            all: ALL_FLAG,
            hours: HOURS_FLAG,
            reviewer: REVIEWER_FLAG,
          },
        },
      },
    },
    role: {
      help: 'Vues agrégées par rôle de cycle',
      children: {
        volant: {
          help: 'Tableau de bord du Goal volant (retards de review)',
          module: './commands/role/volant.ts',
          flags: { hours: HOURS_FLAG, all: ALL_FLAG },
        },
      },
    },
    doctor: {
      help: 'Diagnostique l’installation et l’accès à l’API GitHub',
      module: './commands/doctor.ts',
    },
  },
}

// ---------------------------------------------------------------------------
// Parseur d'arguments
// ---------------------------------------------------------------------------

type ParsedArgs = { positionals: string[]; flags: Map<string, FlagValue> }

/**
 * Gère `--flag`, `--flag=valeur`, `--flag valeur`, `--no-flag` pour les booléens,
 * et `--` comme terminateur (tout ce qui suit devient positionnel).
 */
function parseArgs(argv: string[], specs: Record<string, FlagSpec>): ParsedArgs {
  const positionals: string[] = []
  const flags = new Map<string, FlagValue>()

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] as string

    if (token === '--') {
      positionals.push(...argv.slice(i + 1))
      break
    }

    if (!token.startsWith('-') || token === '-') {
      positionals.push(token)
      continue
    }

    if (!token.startsWith('--')) {
      // `-h` est le seul raccourci admis : les options s'écrivent en entier, ce
      // qui évite d'avoir à arbitrer des lettres au fil des commandes.
      if (token === '-h') {
        flags.set('help', true)
        continue
      }
      throw new UsageError(
        `Option inconnue : ${token}. Les options s’écrivent en entier, ex. --hours 24.`,
      )
    }

    let name = token.slice(2)
    let inline: string | undefined
    const egal = name.indexOf('=')
    if (egal >= 0) {
      inline = name.slice(egal + 1)
      name = name.slice(0, egal)
    }

    let spec = specs[name]
    let negation = false
    if (spec === undefined && name.startsWith('no-')) {
      const base = name.slice(3)
      const specBase = specs[base]
      if (specBase !== undefined && specBase.kind === 'boolean') {
        spec = specBase
        name = base
        negation = true
      }
    }

    if (spec === undefined) throw flagInconnue(name, specs)

    if (spec.kind === 'boolean') {
      if (inline !== undefined) {
        const v = inline.toLowerCase()
        if (v !== 'true' && v !== 'false') {
          throw new UsageError(
            `L’option --${name} est un booléen : écris --${name} ou --no-${name}, ` +
              `pas --${name}=${inline}.`,
          )
        }
        flags.set(name, v === 'true')
      } else {
        flags.set(name, !negation)
      }
      continue
    }

    let valeur = inline
    if (valeur === undefined) {
      const suivant = argv[i + 1]
      if (suivant === undefined || suivant === '--' || suivant.startsWith('--')) {
        throw new UsageError(
          `L’option --${name} attend une valeur, ex. --${name} ` +
            `<${spec.placeholder ?? 'valeur'}>.`,
        )
      }
      valeur = suivant
      i++
    }
    flags.set(name, valeur)
  }

  return { positionals, flags }
}

/** Erreur de flag inconnue, avec suggestion quand une option en est proche. */
function flagInconnue(name: string, specs: Record<string, FlagSpec>): UsageError {
  const connues = Object.keys(specs)
  const proche = suggerer(name, connues)
  return new UsageError(
    `Option inconnue : --${name}.` +
      (proche === undefined ? '' : ` Tu voulais peut-être --${proche} ?`) +
      `\nOptions acceptées ici : ${connues.map((c) => `--${c}`).join(', ')}.`,
  )
}

/**
 * Nom le plus proche parmi `candidats`, ou `undefined` si aucun n'est assez
 * proche. Distance de Levenshtein, juste assez pour rattraper une faute de frappe.
 */
function suggerer(mot: string, candidats: string[]): string | undefined {
  let meilleur: string | undefined
  let score = 3
  for (const candidat of candidats) {
    const d = distance(mot, candidat)
    if (d <= score) {
      score = d
      meilleur = candidat
    }
  }
  return meilleur
}

function distance(a: string, b: string): number {
  let ligne = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const suivante = [i]
    for (let j = 1; j <= b.length; j++) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1
      suivante[j] = Math.min(suivante[j - 1]! + 1, ligne[j]! + 1, ligne[j - 1]! + cout)
    }
    ligne = suivante
  }
  return ligne[b.length]!
}

// ---------------------------------------------------------------------------
// Aide, générée depuis la table
// ---------------------------------------------------------------------------

function specsDe(node: CommandNode): Record<string, FlagSpec> {
  return { ...(node.flags ?? {}), ...GLOBAL_FLAGS }
}

function renderHelp(node: CommandNode, chemin: string[]): string {
  const nom = ['slash', ...chemin].join(' ')
  const lignes: string[] = [couleur.bold(nom), '', `  ${node.help}`, '']

  const usage = node.children
    ? `${nom} <commande> [options]`
    : `${nom}${node.args ? ` ${node.args}` : ''} [options]`
  lignes.push(couleur.bold('USAGE'), `  ${usage}`, '')

  if (node.children) {
    lignes.push(couleur.bold('COMMANDES'))
    const largeur = Math.max(...Object.keys(node.children).map((k) => k.length))
    for (const [nomEnfant, enfant] of Object.entries(node.children)) {
      lignes.push(`  ${nomEnfant.padEnd(largeur)}  ${enfant.help}`)
    }
    lignes.push('')
  }

  const propres = Object.entries(node.flags ?? {})
  const globales = Object.entries(GLOBAL_FLAGS)
  const etiquette = (nomFlag: string, spec: FlagSpec) =>
    spec.kind === 'string'
      ? `--${nomFlag} <${spec.placeholder ?? 'valeur'}>`
      : `--${nomFlag}`
  const largeurFlags = Math.max(
    ...[...propres, ...globales].map(([n, s]) => etiquette(n, s).length),
  )

  if (propres.length > 0) {
    lignes.push(couleur.bold('OPTIONS'))
    for (const [nomFlag, spec] of propres) {
      lignes.push(`  ${etiquette(nomFlag, spec).padEnd(largeurFlags)}  ${spec.help}`)
    }
    lignes.push('')
  }

  lignes.push(couleur.bold('OPTIONS GLOBALES'))
  for (const [nomFlag, spec] of globales) {
    lignes.push(`  ${etiquette(nomFlag, spec).padEnd(largeurFlags)}  ${spec.help}`)
  }

  if (node.children) {
    lignes.push('', couleur.dim(`  Aide d’une commande : ${nom} <commande> --help`))
  }

  return lignes.join('\n')
}

// ---------------------------------------------------------------------------
// Résolution du chemin de commande
// ---------------------------------------------------------------------------

type Resolution = { node: CommandNode; chemin: string[]; reste: string[] }

/**
 * Consomme les premiers tokens tant qu'ils nomment une sous-commande. La première
 * option (ou le premier token qui n'est pas une sous-commande) arrête la descente.
 */
function resolveCommand(argv: string[]): Resolution {
  let node = COMMANDS
  const chemin: string[] = []
  let i = 0

  while (i < argv.length) {
    const token = argv[i] as string
    if (token === '--' || token.startsWith('-')) break
    if (node.children === undefined) break

    const enfant = node.children[token]
    if (enfant === undefined) {
      const dispo = Object.keys(node.children)
      const proche = suggerer(token, dispo)
      throw new UsageError(
        `Commande inconnue : « ${token} » après « ${['slash', ...chemin].join(' ')} ».` +
          (proche === undefined ? '' : ` Tu voulais peut-être « ${proche} » ?`) +
          `\nCommandes disponibles : ${dispo.join(', ')}.`,
      )
    }

    node = enfant
    chemin.push(token)
    i++
  }

  return { node, chemin, reste: argv.slice(i) }
}

// ---------------------------------------------------------------------------
// Fusion des flags dans la configuration
// ---------------------------------------------------------------------------

/**
 * Dernière couche de configuration : la ligne de commande écrase tout le reste.
 * Faite ici plutôt que dans chaque commande, pour que `--hours` ait partout le
 * même sens et la même validation.
 */
function mergeFlagsIntoConfig(config: Config, flags: Map<string, FlagValue>): Config {
  const fusionnee: Config = { ...config }

  const repo = flags.get('repo')
  if (typeof repo === 'string') fusionnee.defaultRepo = repo

  if (flags.get('all') === true) fusionnee.allRepos = true
  if (flags.get('all') === false) fusionnee.allRepos = false

  const hours = flags.get('hours')
  if (typeof hours === 'string') {
    const n = Number(hours)
    if (!Number.isFinite(n) || n <= 0) {
      throw new UsageError(
        `Valeur invalide pour --hours : un nombre strictement positif est attendu, ` +
          `« ${hours} » a été donné.`,
      )
    }
    fusionnee.staleHours = n
  }

  return fusionnee
}

// ---------------------------------------------------------------------------
// Point d'entrée
// ---------------------------------------------------------------------------

async function main(argv: string[]): Promise<number> {
  // Invocation nue : l'aide n'est pas une erreur, c'est ce que l'utilisateur veut.
  if (argv.length === 0) {
    printLine(renderHelp(COMMANDS, []))
    return 0
  }

  const { node, chemin, reste } = resolveCommand(argv)
  const specs = specsDe(node)
  const { positionals, flags } = parseArgs(reste, specs)

  if (flags.get('help') === true) {
    printLine(renderHelp(node, chemin))
    return 0
  }

  if (node.module === undefined) {
    // Groupe atteint sans commande terminale : l'aide part sur stderr pour ne pas
    // polluer un pipe, et le code 2 signale l'invocation incomplète.
    info(renderHelp(node, chemin))
    info('')
    error(`Commande incomplète : précise une sous-commande de « slash ${chemin.join(' ')} ».`)
    return 2
  }

  const json = flags.get('json') === true
  const debug = flags.get('debug') === true
  const config = mergeFlagsIntoConfig(loadConfig(), flags)

  const mod = await importerCommande(node.module, chemin)
  return await mod.run({ flags, positionals, config, json, debug })
}

/**
 * Import paresseux : `slash --help` ne charge aucune commande, et une commande
 * pas encore livrée n'empêche ni l'aide ni `doctor` de fonctionner.
 */
async function importerCommande(cheminModule: string, chemin: string[]): Promise<CommandModule> {
  try {
    return (await import(cheminModule)) as CommandModule
  } catch (err) {
    const code = (err as { code?: string }).code
    if (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND') {
      throw new Error(
        `La commande « slash ${chemin.join(' ')} » n’est pas encore implémentée ` +
          `(module absent : ${cheminModule}).`,
      )
    }
    throw err
  }
}

const argvUtilisateur = process.argv.slice(2)
// `--debug` doit être connu avant même le parsing, pour pouvoir afficher la
// stack d'une erreur survenue pendant le parsing.
const debugPrecoce = argvUtilisateur.includes('--debug')

try {
  process.exitCode = await main(argvUtilisateur)
} catch (err) {
  if (err instanceof UsageError) {
    error(`${couleur.red('Erreur d’usage')} : ${err.message}`)
    error('')
    error('Aide : slash --help')
    process.exitCode = 2
  } else {
    const message = err instanceof Error ? err.message : String(err)
    error(`${couleur.red('Erreur')} : ${message}`)
    if (debugPrecoce && err instanceof Error && err.stack) {
      error('')
      error(err.stack)
    } else if (!debugPrecoce) {
      error(couleur.dim('Relance avec --debug pour voir la trace complète.'))
    }
    process.exitCode = 1
  }
}
