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
 *                                  └→ APPROVED ⇄ SCHEDULED → PUBLISHED → UNPUBLISHED
 * ```
 *
 * The `SUBMITTED → DRAFT` and `UNDER_REVIEW → DRAFT` edges are withdrawal
 * (docs/PRD.md §27).
 *
 * `SCHEDULED → APPROVED` is cancellation of a scheduled publication
 * (docs/PRD.md §22). No document names the resulting status; `APPROVED` is the
 * only one that keeps the article eligible to be scheduled or published again
 * without re-entering review, so the invariant "only approved articles can be
 * scheduled/published" (docs/USER-FLOWS.md §25) still holds afterwards.
 *
 * `UNPUBLISHED` is terminal in this phase: no document defines republication,
 * so no edge is invented for it.
 */
export const STATUS_TRANSITIONS: Readonly<Record<ArticleStatus, readonly ArticleStatus[]>> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['UNDER_REVIEW', 'DRAFT'],
  UNDER_REVIEW: ['CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'DRAFT'],
  CHANGES_REQUESTED: ['RESUBMITTED'],
  RESUBMITTED: ['UNDER_REVIEW'],
  REJECTED: [],
  APPROVED: ['SCHEDULED', 'PUBLISHED'],
  SCHEDULED: ['PUBLISHED', 'APPROVED'],
  PUBLISHED: ['UNPUBLISHED'],
  UNPUBLISHED: [],
};

/**
 * Where a submission lands, keyed by the status it starts from.
 *
 * A first submission becomes `SUBMITTED`; a revision answering reviewer
 * feedback becomes `RESUBMITTED` (docs/USER-FLOWS.md §9). Both are edges the
 * graph above already declares. The target is derived here from the article's
 * stored status and is never supplied by the client.
 */
export const SUBMISSION_TARGET = {
  DRAFT: 'SUBMITTED',
  CHANGES_REQUESTED: 'RESUBMITTED',
} as const satisfies Partial<Record<ArticleStatus, ArticleStatus>>;

export type SubmittableStatus = keyof typeof SUBMISSION_TARGET;

/** Statuses from which the author may submit for review. */
export const SUBMITTABLE_STATUSES: readonly ArticleStatus[] = Object.keys(
  SUBMISSION_TARGET,
) as SubmittableStatus[];

/** Narrowing guard for the submission table above. */
export function isSubmittable(status: ArticleStatus): status is SubmittableStatus {
  return status in SUBMISSION_TARGET;
}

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

/**
 * Statuses an administrator may publish from (docs/USER-FLOWS.md §12).
 *
 * Both paths the documentation draws: "APPROVED → Publish Now → PUBLISHED" and
 * the scheduled route, which an administrator may also short-circuit by
 * publishing a `SCHEDULED` article early.
 */
export const PUBLISHABLE_STATUSES: readonly ArticleStatus[] = ['APPROVED', 'SCHEDULED'];

/**
 * Statuses an administrator may schedule from (docs/PRD.md §22).
 *
 * `SCHEDULED` is included because rescheduling is explicitly documented; it
 * moves the timestamp without changing the status.
 */
export const SCHEDULABLE_STATUSES: readonly ArticleStatus[] = ['APPROVED', 'SCHEDULED'];

/** Only a published article can be unpublished (docs/PRD.md §6.4). */
export const UNPUBLISHABLE_STATUSES: readonly ArticleStatus[] = ['PUBLISHED'];

/**
 * Statuses in which an article may be nominated or featured.
 *
 * `docs/PRD.md` §21 starts the featured workflow at "Approved article". An
 * article that has since been scheduled or published is still that same
 * approved article, so those statuses qualify too. Everything earlier has not
 * passed review, and `REJECTED`/`UNPUBLISHED` are not publishable work.
 */
export const FEATURABLE_STATUSES: readonly ArticleStatus[] = ['APPROVED', 'SCHEDULED', 'PUBLISHED'];

/** The only status the public may read (docs/API.md §3, docs/USER-FLOWS.md §25). */
export const PUBLIC_STATUS: ArticleStatus = 'PUBLISHED';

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
 * Statuses in which the article's *current* version may be written to.
 *
 * `DRAFT` is the working copy before a first submission. `CHANGES_REQUESTED`
 * is the revision window (docs/USER-FLOWS.md §9), but only once the author has
 * cut a fresh version — the version a reviewer judged stays frozen, which
 * `isVersionMutable` cannot see on its own and the service enforces.
 */
export const VERSION_EDITABLE_STATUSES: readonly ArticleStatus[] = ['DRAFT', 'CHANGES_REQUESTED'];

/**
 * A version is editable only while its article is in a writing state.
 *
 * Once an article has been submitted its version is frozen: the reviewer must
 * see exactly what the author sent, and `docs/DATABASE.md` §4 requires
 * versions to be preserved as immutable records. This is the status half of
 * that rule; the other half — "no review points at this version" — needs the
 * reviews collection and lives in the article service.
 */
export function isVersionMutable(status: ArticleStatus): boolean {
  return VERSION_EDITABLE_STATUSES.includes(status);
}

/** Lower-cased, space-separated status for user-facing messages. */
export function humanStatus(status: ArticleStatus): string {
  return status.toLowerCase().replace(/_/g, ' ');
}
