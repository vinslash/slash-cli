/**
 * Ces tests ne sont pas des cas d'école : `test/fixtures/prs.json` est une capture
 * réelle de cinq PR ouvertes de l'org `slash-interim`, prises le 2026-08-24.
 * Chacune couvre une branche de la règle, et deux d'entre elles sont précisément
 * les pièges qu'un filtre naïf sur l'âge de la PR ferait tomber.
 *
 * Lancer : `npm test`
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { reviewWait, selectStale } from '../../src/domain/reviewWait.ts'
import type { RawPullRequest } from '../../src/domain/types.ts'

const fixtures: RawPullRequest[] = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../fixtures/prs.json', import.meta.url)),
    'utf8',
  ),
)

/** Instant de référence fixe : les fixtures sont figées, l'horloge aussi. */
const NOW = new Date('2026-08-24T16:00:00Z')

function pr(repo: string, number: number): RawPullRequest {
  const trouvee = fixtures.find(
    (p) => p.repository.nameWithOwner === repo && p.number === number,
  )
  assert.ok(trouvee, `fixture absente : ${repo}#${number}`)
  return trouvee
}

const INTERIM = 'slash-interim/slash-interim'
const WTKIT = 'slash-interim/wtkit'

test('#914 — review demandée, jamais relue : en attente', () => {
  const r = reviewWait(pr(INTERIM, 914), NOW)

  assert.equal(r.status, 'waiting')
  // L'attente part de la demande de review (12:57:43), pas de l'ouverture de la
  // PR (12:49:24) ni du push, antérieur à l'ouverture.
  assert.equal(r.waitingSince.toISOString(), '2026-08-20T12:57:43.000Z')
  assert.equal(r.hours, 99)
  assert.deepEqual(r.pendingReviewers, ['Florian-Vander-Put'])
})

test("#917 — vieille PR re-soumise puis relue : PAS en attente (le faux positif qu'on évite)", () => {
  const p = pr(INTERIM, 917)
  const r = reviewWait(p, NOW)

  assert.equal(r.status, 'reviewed')
  // La PR a 3 jours mais sa review a été re-demandée le 24 à 12:02, et elle a
  // été relue à 14:42. Un filtre sur `createdAt` l'aurait signalée à 79 h.
  const ageOuverture = Math.round(
    (NOW.getTime() - new Date(p.createdAt).getTime()) / 3_600_000,
  )
  assert.equal(ageOuverture, 79, "l'âge d'ouverture est bien de 79 h")
  assert.equal(r.hours, 4, "mais l'attente réelle n'est que de 4 h")
})

test('#918 — approuvée alors qu\'un relecteur reste sollicité : PAS en attente', () => {
  const r = reviewWait(pr(INTERIM, 918), NOW)

  // Quelqu'un a relu depuis la demande : la PR n'est pas bloquée faute de
  // relecteur, même s'il reste un relecteur sollicité.
  assert.equal(r.status, 'reviewed')
  assert.deepEqual(r.pendingReviewers, ['arthurgeay-slash'])
})

test('#927 — dependabot, aucun relecteur sollicité : orpheline, pas en attente', () => {
  const r = reviewWait(pr(INTERIM, 927), NOW)

  assert.equal(r.status, 'orphan')
  assert.deepEqual(r.pendingReviewers, [])
  // Aucun ReadyForReviewEvent ni ReviewRequestedEvent : c'est le dernier push
  // qui fait référence.
  assert.equal(r.waitingSince.toISOString(), '2026-08-24T14:59:53.000Z')
  assert.equal(r.hours, 1)
})

test('wtkit#113 — PR humaine sans ReadyForReviewEvent : repli sur la demande de review', () => {
  const r = reviewWait(pr(WTKIT, 113), NOW)

  assert.equal(r.status, 'waiting')
  assert.equal(r.waitingSince.toISOString(), '2026-08-20T10:23:20.000Z')
  assert.equal(r.hours, 102)
  assert.deepEqual(r.pendingReviewers, ['LpeytourHs', 'vinslash'])
})

test('selectStale — sur les 5 PR réelles, seules 2 sont à signaler à 24 h', () => {
  const retenues = selectStale(fixtures, { hours: 24, now: NOW })

  assert.deepEqual(
    retenues.map((p) => `${p.repo}#${p.number}`),
    ['slash-interim/wtkit#113', 'slash-interim/slash-interim#914'],
    'triées de la plus longue attente à la plus courte',
  )

  // Le contre-exemple qui justifie tout ce module : un filtre sur l'âge
  // d'ouverture en aurait signalé 3, dont #917 qui vient d'être relue.
  const naif = fixtures.filter(
    (p) => NOW.getTime() - new Date(p.createdAt).getTime() > 24 * 3_600_000,
  )
  assert.equal(naif.length, 3)
  assert.ok(naif.some((p) => p.number === 917))
})

test('selectStale — le seuil écarte les attentes courtes, y compris les orphelines', () => {
  // #927 est orpheline mais n'attend que depuis 1 h : rien à signaler.
  assert.equal(selectStale(fixtures, { hours: 24, now: NOW }).length, 2)

  // Au seuil de 0 h, l'orpheline apparaît — dans sa propre catégorie.
  const toutes = selectStale(fixtures, { hours: 0, now: NOW })
  const orphelines = toutes.filter((p) => p.status === 'orphan')
  assert.deepEqual(
    orphelines.map((p) => p.number),
    [927],
  )
})

test('selectStale — le filtre par relecteur ne garde que mes PR', () => {
  const miennes = selectStale(fixtures, {
    hours: 24,
    now: NOW,
    reviewer: 'vinslash',
  })

  assert.deepEqual(
    miennes.map((p) => `${p.repo}#${p.number}`),
    ['slash-interim/wtkit#113'],
  )

  // Un login qui n'est relecteur de rien ne ramène rien, plutôt que tout.
  assert.deepEqual(
    selectStale(fixtures, { hours: 24, now: NOW, reviewer: 'personne' }),
    [],
  )
})

test('reviewWait — un push après la dernière review relance le compteur', () => {
  // Cas construit à partir d'une fixture réelle : on repousse le dernier push
  // après l'approbation du 24 à 14:42, ce qui doit invalider cette review.
  const base = structuredClone(pr(INTERIM, 917))
  base.commits.nodes = [{ commit: { committedDate: '2026-08-24T15:30:00Z' } }]
  base.reviewRequests.nodes = [
    { requestedReviewer: { __typename: 'User', login: 'vinslash' } },
  ]

  const r = reviewWait(base, NOW)
  assert.equal(r.status, 'waiting')
  assert.equal(r.waitingSince.toISOString(), '2026-08-24T15:30:00.000Z')
})

test('reviewWait — une review invalidée (DISMISSED) ne masque pas une attente', () => {
  const base = structuredClone(pr(INTERIM, 914))
  base.reviews.nodes = [
    {
      state: 'DISMISSED',
      submittedAt: '2026-08-24T10:00:00Z',
      author: { login: 'quelquun' },
    },
  ]

  // La review a été explicitement invalidée : la PR attend toujours un relecteur.
  assert.equal(reviewWait(base, NOW).status, 'waiting')
})

test('reviewWait — une review commencée mais non soumise ne compte pas', () => {
  const base = structuredClone(pr(INTERIM, 914))
  base.reviews.nodes = [
    { state: 'PENDING', submittedAt: null, author: { login: 'quelquun' } },
  ]

  assert.equal(reviewWait(base, NOW).status, 'waiting')
})
