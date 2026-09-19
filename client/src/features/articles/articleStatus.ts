import type { ArticleStatus } from './article.types';
import type { StatusTone } from '../../components/ui/StatusPill';

/**
 * Presentation for the documented article statuses (docs/UI-UX.md §9).
 *
 * The server remains the authority on which actions are legal; these helpers
 * only decide what to show, so the UI never contradicts a rejected request.
 */

const STATUS_LABELS: Record<ArticleStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  CHANGES_REQUESTED: 'Changes requested',
  RESUBMITTED: 'Resubmitted',
  REJECTED: 'Rejected',
  APPROVED: 'Approved',
  SCHEDULED: 'Scheduled',
  PUBLISHED: 'Published',
  UNPUBLISHED: 'Unpublished',
};

const STATUS_TONES: Record<ArticleStatus, StatusTone> = {
  DRAFT: 'neutral',
  SUBMITTED: 'neutral',
  UNDER_REVIEW: 'neutral',
  CHANGES_REQUESTED: 'negative',
  RESUBMITTED: 'neutral',
  REJECTED: 'negative',
  APPROVED: 'positive',
  SCHEDULED: 'positive',
  PUBLISHED: 'positive',
  UNPUBLISHED: 'neutral',
};

/** Dashboard filters, covering the sections documented in UI-UX §9. */
export const STATUS_FILTERS: ReadonlyArray<{ label: string; value: ArticleStatus | 'ALL' }> = [
  { label: 'All', value: 'ALL' },
  { label: 'Drafts', value: 'DRAFT' },
  { label: 'Submitted', value: 'SUBMITTED' },
  { label: 'Under review', value: 'UNDER_REVIEW' },
  { label: 'Changes requested', value: 'CHANGES_REQUESTED' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Published', value: 'PUBLISHED' },
  { label: 'Rejected', value: 'REJECTED' },
];

export function statusLabel(status: ArticleStatus): string {
  return STATUS_LABELS[status];
}

export function statusTone(status: ArticleStatus): StatusTone {
  return STATUS_TONES[status];
}

/**
 * Mirrors the server's editable states.
 *
 * `CHANGES_REQUESTED` carries a second condition the client cannot see on its
 * own — the reviewed version is frozen until a revision is cut — so callers
 * pass `hasOpenRevision` for that case. See `canStartRevision`.
 */
export function isEditable(status: ArticleStatus, hasOpenRevision = false): boolean {
  if (status === 'DRAFT') return true;
  return status === 'CHANGES_REQUESTED' && hasOpenRevision;
}

/** Mirrors the server's submittable states (docs/USER-FLOWS.md §7 and §9). */
export function canSubmit(status: ArticleStatus, hasOpenRevision = false): boolean {
  if (status === 'DRAFT') return true;
  return status === 'CHANGES_REQUESTED' && hasOpenRevision;
}

/**
 * A revision may be started once, and only after changes were requested
 * (docs/PRD.md §18).
 */
export function canStartRevision(status: ArticleStatus, hasOpenRevision: boolean): boolean {
  return status === 'CHANGES_REQUESTED' && !hasOpenRevision;
}

/** Wording for the submit action, which doubles as resubmit. */
export function submitLabel(status: ArticleStatus): string {
  return status === 'CHANGES_REQUESTED' ? 'Resubmit' : 'Submit';
}

/**
 * Wording for the link into the editor from a list.
 *
 * A list row cannot tell whether a revision is already open, so the revision
 * flow itself lives in the editor and this only sets expectations.
 */
export function openArticleLabel(status: ArticleStatus): string {
  if (status === 'DRAFT') return 'Edit';
  if (status === 'CHANGES_REQUESTED') return 'Revise';
  return 'View';
}

/**
 * Mirrors the server's withdrawable states (docs/PRD.md §27).
 *
 * `CHANGES_REQUESTED` and `RESUBMITTED` are deliberately absent: the
 * documentation names only "Submitted/Under Review".
 */
export function canWithdraw(status: ArticleStatus): boolean {
  return status === 'SUBMITTED' || status === 'UNDER_REVIEW';
}

/**
 * Drafts are the only articles an author may delete outright.
 *
 * Narrower than `isEditable` on purpose: an article that has been reviewed
 * carries editorial history.
 */
export function canDelete(status: ArticleStatus): boolean {
  return status === 'DRAFT';
}

/** A short explanation of why the editor is read-only. */
export function readOnlyReason(status: ArticleStatus): string {
  switch (status) {
    case 'SUBMITTED':
      return 'This article is awaiting review. Withdraw it to make further changes.';
    case 'UNDER_REVIEW':
      return 'A reviewer is reading this article. Withdraw it to make further changes.';
    case 'CHANGES_REQUESTED':
      return 'A reviewer has requested changes. Start a new version to revise this article — the version they read stays on the record.';
    case 'RESUBMITTED':
      return 'Your revision is waiting for a reviewer.';
    case 'REJECTED':
      return 'This article was not accepted for publication.';
    default:
      return 'This article can no longer be edited directly.';
  }
}
