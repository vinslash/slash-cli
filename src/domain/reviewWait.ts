/**
 * La règle métier de `slash pr stale` : depuis combien de temps une PR attend
 * une relecture, et est-ce vraiment une attente.
 *
 * Ce module est PUR : aucune I/O, aucun accès réseau, aucune horloge implicite
 * (`now` est toujours passé en paramètre). C'est ce qui le rend testable sur les
 * fixtures réelles de `test/fixtures/prs.json`.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * Pourquoi ce fichier existe
 *
 * « PR en attente de review depuis 24 h » n'est pas « PR ouverte depuis 24 h ».
 * Sur l'org, la PR #917 avait 3 jours mais sa review avait été re-demandée le
 * matin même et elle a été relue 2 h après : un filtre sur l'âge la remontait
 * comme en retard. Un faux positif est plus grave qu'un oubli — si la liste
 * n'est pas fiable, le Goal volant cesse de s'en servir.
 *
 * L'attente se compte donc depuis le plus récent de trois instants :
 *   1. la sortie de brouillon (`ReadyForReviewEvent`), à défaut l'ouverture ;
 *   2. la dernière demande de review (`ReviewRequestedEvent`) ;
 *   3. le dernier push postérieur à la dernière review — pousser du code neuf
 *      remet le compteur à zéro, l'ancienne relecture ne porte plus sur ce diff.
 */

import type {
  RawPullRequest,
  RawReview,
  ReviewWait,
  StalePullRequest,
} from './types.ts'

const READY_FOR_REVIEW = 'ReadyForReviewEvent'
const REVIEW_REQUESTED = 'ReviewRequestedEvent'

const MS_PER_HOUR = 3_600_000

/**
 * Une review « compte » si elle a été soumise et qu'elle porte encore.
 *
 * - `PENDING` : commencée mais jamais soumise (`submittedAt` est nul de toute façon).
 * - `DISMISSED` : explicitement invalidée, généralement parce que le diff a changé.
 *   La PR a de nouveau besoin d'un relecteur : la compter reviendrait à masquer
 *   une attente réelle.
 */
function compte(review: RawReview): boolean {
  return (
    review.submittedAt !== null &&
    review.state !== 'PENDING' &&
    review.state !== 'DISMISSED'
  )
}

/** Le plus récent d'une liste d'instants, en ignorant les absents. */
function plusRecent(dates: (Date | null)[]): Date | null {
  let max: Date | null = null
  for (const d of dates) {
    if (d !== null && (max === null || d.getTime() > max.getTime())) max = d
  }
  return max
}

function versDate(iso: string | null | undefined): Date | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Les relecteurs sollicités qui n'ont pas encore relu. */
function relecteursEnAttente(pr: RawPullRequest): string[] {
  const noms: string[] = []
  for (const { requestedReviewer } of pr.reviewRequests.nodes) {
    if (!requestedReviewer) continue
    // GitHub retire la demande dès que la personne a relu : ce qui reste ici
    // est, par construction, ce qui est encore attendu.
    noms.push(
      requestedReviewer.__typename === 'Team'
        ? `@${requestedReviewer.name}`
        : requestedReviewer.login,
    )
  }
  return noms
}

/**
 * Calcule l'attente de relecture d'une PR.
 *
 * @param pr  PR telle que renvoyée par `src/sources/github.ts`
 * @param now instant de référence, injecté pour rendre la fonction déterministe
 */
export function reviewWait(pr: RawPullRequest, now: Date): ReviewWait {
  const derniereReview = plusRecent(
    pr.reviews.nodes.filter(compte).map((r) => versDate(r.submittedAt)),
  )

  const derniereDemande = plusRecent(
    pr.timelineItems.nodes
      .filter((e) => e.__typename === REVIEW_REQUESTED)
      .map((e) => versDate(e.createdAt)),
  )

  // Une PR jamais passée par l'état brouillon n'a pas de ReadyForReviewEvent :
  // son ouverture fait office de mise à disposition.
  const priseEnCharge =
    plusRecent(
      pr.timelineItems.nodes
        .filter((e) => e.__typename === READY_FOR_REVIEW)
        .map((e) => versDate(e.createdAt)),
    ) ?? versDate(pr.createdAt)

  // Un push postérieur à la dernière review invalide cette review : le compteur
  // repart. S'il n'y a jamais eu de review, tout push compte.
  const dernierPush = versDate(pr.commits.nodes[0]?.commit.committedDate)
  const pushInvalidant =
    dernierPush !== null &&
    (derniereReview === null ||
      dernierPush.getTime() > derniereReview.getTime())
      ? dernierPush
      : null

  // `priseEnCharge` est non nul en pratique (createdAt est toujours présent) ;
  // le repli protège d'une réponse GitHub tronquée.
  const waitingSince =
    plusRecent([priseEnCharge, derniereDemande, pushInvalidant]) ??
    new Date(pr.createdAt)

  const pendingReviewers = relecteursEnAttente(pr)
  const hours = Math.round(
    (now.getTime() - waitingSince.getTime()) / MS_PER_HOUR,
  )

  let status: ReviewWait['status']
  if (
    derniereReview !== null &&
    derniereReview.getTime() >= waitingSince.getTime()
  ) {
    // Quelqu'un a relu depuis que la PR attend : elle n'est pas bloquée faute
    // de relecteur, même s'il reste des relecteurs sollicités.
    status = 'reviewed'
  } else if (pendingReviewers.length === 0) {
    // Personne n'a été sollicité. Ce n'est pas un retard de relecteur mais un
    // oubli d'assignation — c'est le cas de tous les bumps dependabot.
    status = 'orphan'
  } else {
    status = 'waiting'
  }

  return { status, waitingSince, hours, pendingReviewers }
}

export type SelectStaleOptions = {
  /** Seuil d'ancienneté en heures, au-delà duquel l'attente est signalée. */
  hours: number
  now: Date
  /**
   * Ne garder que les PR dont ce login est relecteur sollicité. Utilisé par la
   * vue du reviewer attitré. Écarte mécaniquement les `orphan`, qui n'ont aucun
   * relecteur.
   */
  reviewer?: string
}

/**
 * Applique la règle à un lot de PR et ne garde que ce qui mérite l'attention :
 * les PR qui attendent au-delà du seuil. Triées de la plus ancienne attente à
 * la plus récente — c'est l'ordre dans lequel il faut les traiter.
 */
export function selectStale(
  prs: RawPullRequest[],
  opts: SelectStaleOptions,
): StalePullRequest[] {
  const retenues: StalePullRequest[] = []

  for (const pr of prs) {
    // Les brouillons ne sont pas soumis à relecture. La source les exclut déjà,
    // ce filtre garde la fonction correcte si on lui passe un lot non filtré.
    if (pr.isDraft) continue

    const attente = reviewWait(pr, opts.now)
    if (attente.status === 'reviewed') continue
    if (attente.hours < opts.hours) continue
    if (
      opts.reviewer !== undefined &&
      !attente.pendingReviewers.includes(opts.reviewer)
    ) {
      continue
    }

    retenues.push({
      ...attente,
      number: pr.number,
      title: pr.title,
      url: pr.url,
      repo: pr.repository.nameWithOwner,
      author: pr.author?.login ?? 'inconnu',
    })
  }

  return retenues.sort((a, b) => b.hours - a.hours)
}
