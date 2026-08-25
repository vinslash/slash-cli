/**
 * Sorties de la CLI.
 *
 * Contrat : en mode `--json`, stdout ne contient QUE le document JSON. Tout le
 * reste — titres, avertissements, comptes rendus — part sur stderr. C'est ce qui
 * permet d'enchaîner `slash pr stale --json | jq …` sans filtrer quoi que ce soit.
 */

/** Écrit le document JSON sur stdout, indenté à 2 espaces. */
export function printJson(data: unknown): void {
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`)
}

/** Ligne de texte destinée à la lecture humaine, sur stdout. */
export function printLine(texte = ''): void {
  process.stdout.write(`${texte}\n`)
}

/** Message d'information : toujours sur stderr, jamais dans le flux de données. */
export function info(message = ''): void {
  process.stderr.write(`${message}\n`)
}

/** Avertissement, sur stderr. */
export function warn(message: string): void {
  process.stderr.write(`${message}\n`)
}

/** Erreur, sur stderr. */
export function error(message: string): void {
  process.stderr.write(`${message}\n`)
}
