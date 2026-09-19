import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import type { ArticleStatus } from './article.types.js';

/**
 * The article state machine (docs/ARCHITECTURE.md §8, docs/PRD.md §17).
 *
 * The full documented graph is declared here so every transition has a single
 * authority. Only the moves this phase exposes have endpoints — the reviewer,
 * publishing and admin transitions are declared but unreachable until their
 * phases add the actions that perform them.
 *
 * ```text
 * DRAFT → SUBMITTED → UNDER_REVIEW ┬→ CHANGES_REQUESTED → RESUBMITTED → UNDER_REVIEW
 *                                  ├→ REJECTED
 *                                  └→ APPROVED → SCHEDULED → PUBLISHED → UNPUBLISHED
 * ```
 *
 * The `SUBMITTED → DRAFT` and `UNDER_REVIEW → DRAFT` edges are withdrawal
 * (docs/PRD.md §27).
 */
export const STATUS_TRANSITIONS: Readonly<Record<ArticleStatus, readonly ArticleStatus[]>> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['UNDER_REVIEW', 'DRAFT'],
  UNDER_REVIEW: ['CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'DRAFT'],
  CHANGES_REQUESTED: ['RESUBMITTED'],
  RESUBMITTED: ['UNDER_REVIEW'],
  REJECTED: [],
  APPROVED: ['SCHEDULED', 'PUBLISHED'],
  SCHEDULED: ['PUBLISHED'],
  PUBLISHED: ['UNPUBLISHED'],
  UNPUBLISHED: [],
};

/** Statuses from which the author may submit for review. */
export const SUBMITTABLE_STATUSES: readonly ArticleStatus[] = ['DRAFT'];

/**
 * Statuses from which the author may withdraw.
 *
 * Exactly the two the documentation names — "Submitted/Under Review"
 * (docs/PRD.md §27). `RESUBMITTED` is deliberately absent because the
 * documentation does not list it.
 */
export const WITHDRAWABLE_STATUSES: readonly ArticleStatus[] = ['SUBMITTED', 'UNDER_REVIEW'];

/**
 * Statuses in which the author may cut a new version of their article.
 *
 * `docs/PRD.md` §18 places the next version immediately after reviewer
 * feedback, which is the `CHANGES_REQUESTED` state.
 */
export const VERSIONABLE_STATUSES: readonly ArticleStatus[] = ['CHANGES_REQUESTED'];

export function canTransition(from: ArticleStatus, to: ArticleStatus): boolean {
  return STATUS_TRANSITIONS[from].includes(to);
}

/** Throws unless the move is part of the documented graph. */
export function assertTransition(from: ArticleStatus, to: ArticleStatus): void {
  if (!canTransition(from, to)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      `An article that is ${humanStatus(from)} cannot become ${humanStatus(to)}.`,
    );
  }
}

/**
 * A version is editable only while it is the working copy of a draft.
 *
 * Once an article has been submitted its version is frozen: the reviewer must
 * see exactly what the author sent, and `docs/DATABASE.md` §4 requires
 * versions to be preserved as immutable records.
 */
export function isVersionMutable(status: ArticleStatus): boolean {
  return status === 'DRAFT';
}

/** Lower-cased, space-separated status for user-facing messages. */
export function humanStatus(status: ArticleStatus): string {
  return status.toLowerCase().replace(/_/g, ' ');
}
