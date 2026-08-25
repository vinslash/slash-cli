/**
 * Rendu tabulaire aligné et couleurs ANSI.
 *
 * Deux règles tiennent tout ce module :
 *   - la couleur n'apparaît que si stdout est un terminal ET que `NO_COLOR` n'est
 *     pas défini (convention no-color.org). Redirigé ou piped, le rendu est
 *     totalement brut : aucun code d'échappement à filtrer côté appelant.
 *   - la couleur est appliquée APRÈS le calcul des largeurs et le rembourrage,
 *     sinon les codes invisibles décalent l'alignement.
 *
 * Aucune dépendance : les séquences ANSI sont écrites à la main.
 */

const ANSI = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  blue: '\u001b[34m',
  cyan: '\u001b[36m',
} as const

/** La couleur est-elle autorisée sur la sortie standard ? */
export function colorEnabled(): boolean {
  if (process.env['NO_COLOR'] !== undefined) return false
  if (process.env['TERM'] === 'dumb') return false
  return process.stdout.isTTY === true
}

function peindre(code: string, texte: string): string {
  return colorEnabled() ? `${code}${texte}${ANSI.reset}` : texte
}

/** Helpers de couleur, transparents quand la couleur est désactivée. */
export const couleur = {
  bold: (t: string) => peindre(ANSI.bold, t),
  dim: (t: string) => peindre(ANSI.dim, t),
  red: (t: string) => peindre(ANSI.red, t),
  green: (t: string) => peindre(ANSI.green, t),
  yellow: (t: string) => peindre(ANSI.yellow, t),
  blue: (t: string) => peindre(ANSI.blue, t),
  cyan: (t: string) => peindre(ANSI.cyan, t),
}

// ---------------------------------------------------------------------------
// Largeurs et troncature
// ---------------------------------------------------------------------------

const ANSI_RE = /\u001b\[[0-9;]*m/g

/** Longueur visible : les codes ANSI déjà présents ne comptent pas. */
export function visibleWidth(texte: string): number {
  return [...texte.replace(ANSI_RE, '')].length
}

/**
 * Tronque à `max` caractères visibles en remplaçant la fin par « … ».
 * Sert surtout aux titres de PR, qui sont longs et sans limite utile.
 */
export function truncate(texte: string, max: number): string {
  if (max <= 0) return ''
  const chars = [...texte.replace(ANSI_RE, '')]
  if (chars.length <= max) return chars.join('')
  if (max === 1) return '…'
  return `${chars.slice(0, max - 1).join('').trimEnd()}…`
}

function pad(texte: string, largeur: number, align: 'left' | 'right'): string {
  const manque = Math.max(0, largeur - visibleWidth(texte))
  const espaces = ' '.repeat(manque)
  return align === 'right' ? espaces + texte : texte + espaces
}

// ---------------------------------------------------------------------------
// Tableau
// ---------------------------------------------------------------------------

export type Column<T> = {
  /** En-tête affiché. */
  header: string
  /** Extrait la valeur textuelle de la ligne. */
  value: (ligne: T) => string
  /** Alignement du contenu (défaut : `left`). */
  align?: 'left' | 'right'
  /** Largeur maximale ; au-delà, la valeur est tronquée. */
  maxWidth?: number
  /** Colorisation appliquée après rembourrage (donc sans casser l'alignement). */
  color?: (texte: string, ligne: T) => string
}

/**
 * Rend un tableau aligné. Retourne la chaîne complète (sans saut de ligne final)
 * pour laisser l'appelant décider de la sortie et de l'espacement.
 */
export function renderTable<T>(colonnes: Column<T>[], lignes: T[]): string {
  const cellules = lignes.map((ligne) =>
    colonnes.map((col) => {
      const brut = col.value(ligne)
      return col.maxWidth !== undefined ? truncate(brut, col.maxWidth) : brut
    }),
  )

  const largeurs = colonnes.map((col, i) => {
    const enTete = col.maxWidth !== undefined ? truncate(col.header, col.maxWidth) : col.header
    let largeur = visibleWidth(enTete)
    for (const ligneCellules of cellules) {
      largeur = Math.max(largeur, visibleWidth(ligneCellules[i] ?? ''))
    }
    return largeur
  })

  const sortie: string[] = []

  sortie.push(
    couleur.bold(
      colonnes
        .map((col, i) => {
          const enTete =
            col.maxWidth !== undefined ? truncate(col.header, col.maxWidth) : col.header
          return pad(enTete, largeurs[i] ?? 0, col.align ?? 'left')
        })
        .join('  ')
        .trimEnd(),
    ),
  )

  sortie.push(couleur.dim(largeurs.map((l) => '─'.repeat(l)).join('  ')))

  for (const [index, ligneCellules] of cellules.entries()) {
    const ligne = lignes[index] as T
    sortie.push(
      colonnes
        .map((col, i) => {
          const rembourre = pad(ligneCellules[i] ?? '', largeurs[i] ?? 0, col.align ?? 'left')
          return col.color ? col.color(rembourre, ligne) : rembourre
        })
        .join('  ')
        .trimEnd(),
    )
  }

  return sortie.join('\n')
}

// ---------------------------------------------------------------------------
// Durées
// ---------------------------------------------------------------------------

/**
 * Durée lisible à partir d'un nombre d'heures : `3 h`, `26 h`, `4 j 3 h`.
 *
 * On reste en heures jusqu'à 48 h : c'est l'unité dans laquelle le Goal volant
 * raisonne (« plus de 24 h »), et « 1 j 2 h » y serait moins parlant que « 26 h ».
 */
export function formatHours(heures: number): string {
  if (!Number.isFinite(heures) || heures < 0) return '—'
  const total = Math.round(heures)
  if (total < 48) return `${total} h`
  const jours = Math.floor(total / 24)
  const reste = total % 24
  return reste === 0 ? `${jours} j` : `${jours} j ${reste} h`
}
