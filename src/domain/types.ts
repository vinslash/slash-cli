/**
 * Contrat de données partagé entre les sources (I/O) et le domaine (pur).
 *
 * Les types `Raw*` décrivent la forme brute renvoyée par l'API GitHub GraphQL.
 * `src/sources/github.ts` les produit, `src/domain/` les consomme sans jamais
 * faire d'I/O — c'est ce qui rend les règles métier testables sur fixtures.
 */

// ---------------------------------------------------------------------------
// Forme brute renvoyée par GitHub (cf. la requête dans src/sources/github.ts)
// ---------------------------------------------------------------------------

export type RawTimelineItem = {
  /** `ReviewRequestedEvent` | `ReadyForReviewEvent` | `ConvertToDraftEvent` */
  __typename: string
  createdAt: string
}

export type RawReview = {
  /** `PENDING` | `COMMENTED` | `APPROVED` | `CHANGES_REQUESTED` | `DISMISSED` */
  state: string
  /** `null` tant que la review n'est pas soumise */
  submittedAt: string | null
  author: { login: string } | null
}

export type RawReviewRequest = {
  requestedReviewer:
    | { __typename: 'User'; login: string }
    | { __typename: 'Team'; name: string }
    | null
}

export type RawPullRequest = {
  number: number
  title: string
  isDraft: boolean
  createdAt: string
  url: string
  repository: { nameWithOwner: string }
  author: { login: string } | null
  reviewRequests: { nodes: RawReviewRequest[] }
  reviews: { nodes: RawReview[] }
  commits: { nodes: { commit: { committedDate: string } }[] }
  timelineItems: { nodes: RawTimelineItem[] }
}

// ---------------------------------------------------------------------------
// Sortie du domaine
// ---------------------------------------------------------------------------

/**
 * Trois états, pas un booléen — chacun appelle une action différente.
 *
 * - `waiting`  : des relecteurs sont sollicités, aucun n'a relu depuis que la PR
 *                attend. C'est le retard de review au sens de la fiche du Goal volant.
 * - `orphan`   : personne n'a été sollicité. Pas un retard de relecteur : un oubli
 *                d'assignation. C'est le cas de tous les bumps dependabot.
 * - `reviewed` : quelqu'un a relu depuis la dernière sollicitation. Non affiché.
 */
export type ReviewStatus = 'waiting' | 'orphan' | 'reviewed'

export type ReviewWait = {
  status: ReviewStatus
  /**
   * Instant depuis lequel la PR attend une relecture : le plus récent de
   * (ready-for-review, dernière review demandée, dernier push postérieur à la
   * dernière review). Ce n'est PAS la date de création de la PR.
   */
  waitingSince: Date
  /** Heures écoulées depuis `waitingSince`, arrondies. */
  hours: number
  /** Relecteurs sollicités et n'ayant pas encore relu. Vide si `orphan`. */
  pendingReviewers: string[]
}

/** Une PR décorée de son verdict, prête à être rendue. */
export type StalePullRequest = ReviewWait & {
  number: number
  title: string
  url: string
  repo: string
  author: string
}
