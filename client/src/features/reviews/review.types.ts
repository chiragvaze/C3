import type { JSONContent } from '@tiptap/react';
import type { ArticleStatus } from '../articles/article.types';

export type ReviewDecision = 'REQUEST_CHANGES' | 'REJECT' | 'APPROVE';

export const INLINE_ERROR_TYPES = [
  'GRAMMAR',
  'FACTUAL',
  'FORMATTING',
  'CONTENT',
  'CLARITY',
  'OTHER',
] as const;

export type InlineErrorType = (typeof INLINE_ERROR_TYPES)[number];

export interface InlineComment {
  from: number;
  to: number;
  selectedText: string;
  comment: string;
  errorType: InlineErrorType;
}

export interface Review {
  id: string;
  articleId: string;
  articleVersionId: string;
  /** The version this review judged (docs/PRD.md §20). */
  articleVersionNumber: number;
  reviewer: { id: string; fullName: string; username: string } | null;
  decision: ReviewDecision;
  overallFeedback: string;
  inlineComments: InlineComment[];
  createdAt: string;
}

export interface ReviewQueueItem {
  articleId: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  category: { id: string; name: string } | null;
  author: { id: string; fullName: string; username: string } | null;
  submittedAt: string;
  lockExpiredAt: string | null;
}

export interface ClaimedArticle extends ReviewQueueItem {
  claimedAt: string;
  lockExpiresAt: string;
  versionNumber: number;
  content: JSONContent | null;
}

export interface SubmitReviewPayload {
  decision: ReviewDecision;
  overallFeedback: string;
  inlineComments: InlineComment[];
}
