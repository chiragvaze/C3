/**
 * Review enums exactly as documented in `docs/DATABASE.md` §5 and
 * `docs/PRD.md` §20.
 */

export const REVIEW_DECISIONS = ['REQUEST_CHANGES', 'REJECT', 'APPROVE'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const INLINE_ERROR_TYPES = [
  'GRAMMAR',
  'FACTUAL',
  'FORMATTING',
  'CONTENT',
  'CLARITY',
  'OTHER',
] as const;
export type InlineErrorType = (typeof INLINE_ERROR_TYPES)[number];

/** Article status produced by each decision (docs/ARCHITECTURE.md §8). */
export const DECISION_OUTCOME = {
  REQUEST_CHANGES: 'CHANGES_REQUESTED',
  REJECT: 'REJECTED',
  APPROVE: 'APPROVED',
} as const;

export interface InlineCommentDto {
  from: number;
  to: number;
  selectedText: string;
  /** Text just before / after the passage in the reviewed version. */
  quotePrefix: string;
  quoteSuffix: string;
  comment: string;
  errorType: InlineErrorType;
}

export interface ReviewDto {
  id: string;
  articleId: string;
  articleVersionId: string;
  /** Derived from `articleVersionId` so history can name the version judged. */
  articleVersionNumber: number;
  reviewer: { id: string; fullName: string; username: string } | null;
  decision: ReviewDecision;
  overallFeedback: string;
  inlineComments: InlineCommentDto[];
  createdAt: string;
}

/** An article waiting to be claimed (docs/PRD.md §19.1). */
export interface ReviewQueueItemDto {
  articleId: string;
  title: string;
  slug: string;
  status: string;
  category: { id: string; name: string } | null;
  author: { id: string; fullName: string; username: string } | null;
  submittedAt: string;
  /** Present when a lock exists but has expired. */
  lockExpiredAt: string | null;
}

/** An article the caller currently holds a lock on. */
export interface ClaimedArticleDto extends ReviewQueueItemDto {
  claimedAt: string;
  lockExpiresAt: string;
  versionNumber: number;
  content: unknown;
}
