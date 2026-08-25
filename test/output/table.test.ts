/**
 * Rendu tabulaire : alignement, hyperliens, et neutralité en sortie non interactive.
 *
 * Ce qui est réellement protégé ici : une URL fait 50 à 70 caractères, une cellule
 * liée en fait 17. Si le calcul de largeur cessait d'ignorer les séquences
 * d'hyperlien, toutes les colonnes suivantes se décaleraient — et l'erreur serait
 * invisible en revue, parce que le code source, lui, resterait aligné.
 *
 * Lancer : `npm test`
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  hyperlink,
  linksEnabled,
  renderTable,
  truncate,
  visibleWidth,
  formatHours,
} from '../../src/output/table.ts'
import type { Column } from '../../src/output/table.ts'

// Construit sans littéral de contrôle, pour que le fichier reste lisible.
const ESC = String.fromCharCode(27)
const BEL = String.fromCharCode(7)

/** Séquence OSC 8 telle qu'un terminal la reçoit, terminateur ST. */
function lienBrut(texte: string, url: string): string {
  return `${ESC}]8;;${url}${ESC}\\${texte}${ESC}]8;;${ESC}\\`
}

type Ligne = { nom: string; url: string }

const LIGNES: Ligne[] = [
  { nom: 'court#1', url: 'https://example.test/1' },
  {
    nom: 'slash-interim#914',
    url: 'https://github.com/slash-interim/slash-interim/pull/914',
  },
  { nom: 'wtkit#113', url: 'https://github.com/slash-interim/wtkit/pull/113' },
]

function colonnes(): Column<Ligne>[] {
  return [
    { header: 'PR', value: (l) => l.nom, maxWidth: 26, link: (l) => l.url },
    { header: 'Attente', value: () => '4 j 3 h', align: 'right' },
    { header: 'Titre', value: () => 'un titre' },
  ]
}

test('visibleWidth ignore les séquences d’hyperlien', () => {
  const url = 'https://github.com/slash-interim/slash-interim/pull/914'
  assert.equal(visibleWidth(lienBrut('abc', url)), 3)

  // Le terminateur BEL est accepté aussi : certains terminaux l'émettent.
  const avecBel = `${ESC}]8;;${url}${BEL}abc${ESC}]8;;${BEL}`
  assert.equal(visibleWidth(avecBel), 3)
})

test('visibleWidth ignore aussi les codes couleur, et les deux combinés', () => {
  const url = 'https://example.test/tres/longue/url/qui/depasse'
  assert.equal(visibleWidth(`${ESC}[1mabc${ESC}[0m`), 3)
  assert.equal(visibleWidth(`${ESC}[33m${lienBrut('abc', url)}${ESC}[0m`), 3)
})

test('truncate compte les caractères visibles, pas les octets d’échappement', () => {
  assert.equal(visibleWidth(truncate('abcdefghij', 5)), 5)
})

test('hors terminal, aucun hyperlien n’est émis', () => {
  // Les tests tournent sans TTY : la sortie doit rester exploitable par un pipe.
  assert.equal(linksEnabled(), false)
  assert.equal(hyperlink('abc', 'https://example.test/'), 'abc')

  const rendu = renderTable(colonnes(), LIGNES)
  assert.ok(!rendu.includes(ESC), 'aucune séquence d’échappement hors terminal')
  assert.ok(
    !rendu.includes('https://'),
    'l’URL ne doit pas fuir dans la cellule : elle ferait exploser la colonne',
  )
})

test('les colonnes restent alignées quelles que soient les URL', () => {
  const rendu = renderTable(colonnes(), LIGNES)
  const lignes = rendu.split('\n')

  // Toutes les lignes de données ont la même largeur visible.
  const donnees = lignes.filter((l) => l.includes('#'))
  assert.equal(donnees.length, 3)
  const largeurs = new Set(donnees.map((l) => visibleWidth(l)))
  assert.equal(largeurs.size, 1, `largeurs divergentes : ${[...largeurs].join(', ')}`)

  // La deuxième colonne commence à la même position partout, en-tête inclus.
  const positions = new Set(
    lignes.filter((l) => l.includes('4 j 3 h')).map((l) => l.indexOf('4 j 3 h')),
  )
  assert.equal(positions.size, 1)
})

test('une ligne sans URL n’est pas liée, sans casser le tableau', () => {
  const cols: Column<Ligne>[] = [
    {
      header: 'PR',
      value: (l) => l.nom,
      // Seule la deuxième ligne est liée.
      link: (l) => (l.nom === 'wtkit#113' ? l.url : undefined),
    },
    { header: 'Titre', value: () => 'x' },
  ]
  const rendu = renderTable(cols, LIGNES)
  assert.equal(new Set(rendu.split('\n').filter((l) => l.includes('#')).map(visibleWidth)).size, 1)
})

test('formatHours reste en heures sous 48 h, puis passe en jours', () => {
  // Le Goal volant raisonne en heures (« plus de 24 h ») : « 26 h » est plus
  // parlant que « 1 j 2 h » près du seuil.
  assert.equal(formatHours(3), '3 h')
  assert.equal(formatHours(26), '26 h')
  assert.equal(formatHours(47), '47 h')
  assert.equal(formatHours(48), '2 j')
  assert.equal(formatHours(99), '4 j 3 h')
  assert.equal(formatHours(-1), '—')
})
