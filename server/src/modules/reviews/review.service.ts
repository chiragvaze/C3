import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import { findById as findUserById } from '../users/user.repository.js';
import * as articleRepository from '../articles/article.repository.js';
import { findCategoryById } from '../categories/category.service.js';
import type { ArticleDocument } from '../articles/article.model.js';
import type { ArticleStatus } from '../articles/article.types.js';
import * as reviewRepository from './review.repository.js';
import { recordAudit } from '../audit/audit.service.js';
import type { AuditAction } from '../audit/auditLog.model.js';
import {
  DECISION_OUTCOME,
  type ClaimedArticleDto,
  type ReviewDto,
  type ReviewQueueItemDto,
} from './review.types.js';
import type { ReviewDocument } from './review.model.js';
import type { ReassignReviewInput, SubmitReviewInput } from './review.validation.js';

/** Lock lifetime comes from configuration, never a constant (docs/PRD.md §19.3). */
function lockExpiry(from: Date): Date {
  return new Date(from.getTime() + env.REVIEW_LOCK_TIMEOUT_MINUTES * 60 * 1000);
}

function alreadyClaimed(): ApiError {
  return new ApiError(
    409,
    ERROR_CODES.ARTICLE_ALREADY_CLAIMED,
    'Another reviewer is already reviewing this article.',
  );
}

function lockExpired(): ApiError {
  return new ApiError(
    409,
    ERROR_CODES.REVIEW_LOCK_EXPIRED,
    'Your review lock is no longer valid. Claim the article again to continue.',
  );
}

async function loadArticle(articleId: string): Promise<ArticleDocument> {
  const article = await articleRepository.findArticleById(articleId);
  if (!article) throw ApiError.notFound('Article not found.');
  return article;
}

async function toQueueItem(article: ArticleDocument, now: Date): Promise<ReviewQueueItemDto> {
  const author = await findUserById(article.authorId.toString());
  const category = article.categoryId ? await findCategoryById(article.categoryId) : null;
  const expiresAt = article.review?.lockExpiresAt ?? null;

  return {
    articleId: article.id as string,
    title: article.title,
    slug: article.slug,
    status: article.status,
    category: category ? { id: category.id as string, name: category.name } : null,
    author: author
      ? {
          id: author.id as string,
          fullName: author.profile.fullName,
          username: author.profile.username,
        }
      : null,
    submittedAt: (article.updatedAt as Date).toISOString(),
    lockExpiredAt: expiresAt && expiresAt < now ? expiresAt.toISOString() : null,
  };
}

async function toReviewDto(review: ReviewDocument): Promise<ReviewDto> {
  const reviewer = await findUserById(review.reviewerId.toString());
  // The version number is derived, not stored: docs/PRD.md §20 requires review
  // history to record which version was judged, and a raw ObjectId cannot be
  // shown to a reader.
  const version = await articleRepository.findVersionById(review.articleVersionId);

  return {
    id: review.id as string,
    articleId: review.articleId.toString(),
    articleVersionId: review.articleVersionId.toString(),
    articleVersionNumber: version?.versionNumber ?? 0,
    reviewer: reviewer
      ? {
          id: reviewer.id as string,
          fullName: reviewer.profile.fullName,
          username: reviewer.profile.username,
        }
      : null,
    decision: review.decision,
    overallFeedback: review.overallFeedback,
    inlineComments: review.inlineComments.map((comment) => ({
      from: comment.from,
      to: comment.to,
      selectedText: comment.selectedText,
      comment: comment.comment,
      errorType: comment.errorType,
    })),
    createdAt: (review.createdAt as Date).toISOString(),
  };
}

/** The reviewer queue (docs/PRD.md §19.1). */
export async function listAvailable(reviewer: UserDocument): Promise<ReviewQueueItemDto[]> {
  const now = new Date();
  const articles = await articleRepository.findClaimableArticles(reviewer._id, now);
  return Promise.all(articles.map((article) => toQueueItem(article, now)));
}

/**
 * Claim an article (docs/USER-FLOWS.md §8).
 *
 * The whole precondition lives in one conditional update, so exactly one of
 * two simultaneous claims can succeed.
 */
export async function claimArticle(
  reviewer: UserDocument,
  articleId: string,
): Promise<ClaimedArticleDto> {
  const article = await loadArticle(articleId);

  if (article.authorId.toString() === (reviewer.id as string)) {
    throw ApiError.forbidden('You cannot review your own article.');
  }

  const now = new Date();
  const claimed = await articleRepository.claimArticle({
    articleId: article._id,
    reviewerId: reviewer._id,
    now,
    lockExpiresAt: lockExpiry(now),
  });

  if (!claimed) {
    // Either another reviewer holds a live lock, or the article is not in a
    // claimable state at all.
    throw alreadyClaimed();
  }

  logger.info(`Article ${articleId} claimed by reviewer ${reviewer.id as string}.`);
  return buildClaimedArticle(claimed, now);
}

async function buildClaimedArticle(
  article: ArticleDocument,
  now: Date,
): Promise<ClaimedArticleDto> {
  const base = await toQueueItem(article, now);
  const version = article.currentVersionId
    ? await articleRepository.findVersionById(article.currentVersionId)
    : null;

  return {
    ...base,
    claimedAt: (article.review?.claimedAt ?? now).toISOString(),
    lockExpiresAt: (article.review?.lockExpiresAt ?? now).toISOString(),
    versionNumber: version?.versionNumber ?? 0,
    content: version?.content ?? null,
  };
}

/**
 * Release a lock (docs/USER-FLOWS.md §24).
 *
 * The article keeps its `UNDER_REVIEW` status — no undocumented transition is
 * introduced — but becomes claimable again because the lock is gone.
 */
export async function releaseClaim(user: UserDocument, articleId: string): Promise<void> {
  const article = await loadArticle(articleId);
  const isAdmin = user.role === 'ADMIN';
  const holderId = article.review?.reviewerId?.toString() ?? null;

  if (holderId === null) {
    throw new ApiError(409, ERROR_CODES.ARTICLE_INVALID_STATE, 'This article is not claimed.');
  }

  if (!isAdmin && holderId !== (user.id as string)) {
    throw ApiError.forbidden('Only the assigned reviewer can release this article.');
  }

  const released = await articleRepository.releaseClaim({
    articleId: article._id,
    ...(isAdmin ? {} : { reviewerId: user._id }),
  });

  if (!released) {
    throw ApiError.forbidden('Only the assigned reviewer can release this article.');
  }

  if (isAdmin && holderId !== (user.id as string)) {
    // An administrator breaking someone else's lock is an override, and
    // docs/SECURITY.md §8 requires those to be audited.
    await recordAudit({
      actorId: user._id,
      action: 'REVIEW_LOCK_OVERRIDDEN',
      targetType: 'ARTICLE',
      targetId: article._id,
      metadata: { previousReviewerId: holderId },
    });
  }

  logger.info(`Review lock released on article ${articleId} by user ${user.id as string}.`);
}

/** The reviewer's own workload and history. */
export async function listMyReviews(reviewer: UserDocument): Promise<{
  current: ClaimedArticleDto[];
  reviews: ReviewDto[];
}> {
  const now = new Date();
  const locked = await articleRepository.findArticlesLockedBy(reviewer._id, now);
  const reviews = await reviewRepository.findReviewsByReviewer(reviewer._id);

  return {
    current: await Promise.all(locked.map((article) => buildClaimedArticle(article, now))),
    reviews: await Promise.all(reviews.map(toReviewDto)),
  };
}

/**
 * Review history for an article.
 *
 * Readable by the author, the currently assigned reviewer, and administrators.
 */
export async function listArticleReviews(
  user: UserDocument,
  articleId: string,
): Promise<ReviewDto[]> {
  const article = await loadArticle(articleId);

  const viewerId = user.id as string;
  const isAuthor = article.authorId.toString() === viewerId;
  const isAssignedReviewer = (article.review?.reviewerId?.toString() ?? null) === viewerId;
  const isAdmin = user.role === 'ADMIN';

  if (!isAuthor && !isAssignedReviewer && !isAdmin) {
    throw ApiError.forbidden('You do not have permission to view this review history.');
  }

  const reviews = await reviewRepository.findReviewsForArticle(article._id);
  return Promise.all(reviews.map(toReviewDto));
}

const DECISION_AUDIT_ACTION = {
  APPROVE: 'REVIEW_DECISION_APPROVE',
  REQUEST_CHANGES: 'REVIEW_DECISION_REQUEST_CHANGES',
  REJECT: 'REVIEW_DECISION_REJECT',
} as const satisfies Record<string, AuditAction>;

/**
 * Submit a review decision (docs/PRD.md §20, docs/USER-FLOWS.md §9–§11).
 *
 * The status change is applied first, through a conditional update that
 * re-asserts the lock. Only once that has succeeded is the review recorded, so
 * a reviewer whose lock lapsed cannot leave a decision behind.
 */
export async function submitReview(
  reviewer: UserDocument,
  articleId: string,
  input: SubmitReviewInput,
): Promise<ReviewDto> {
  const article = await loadArticle(articleId);
  const now = new Date();

  if (article.status !== 'UNDER_REVIEW') {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article is not currently under review.',
    );
  }

  const holderId = article.review?.reviewerId?.toString() ?? null;
  if (holderId !== (reviewer.id as string)) {
    throw ApiError.forbidden('Only the assigned reviewer can review this article.');
  }

  const expiresAt = article.review?.lockExpiresAt ?? null;
  if (!expiresAt || expiresAt <= now) {
    throw lockExpired();
  }

  if (!article.currentVersionId) {
    throw ApiError.notFound('Article not found.');
  }

  const nextStatus = DECISION_OUTCOME[input.decision] satisfies ArticleStatus;

  const updated = await articleRepository.applyReviewDecision({
    articleId: article._id,
    reviewerId: reviewer._id,
    now,
    nextStatus,
  });

  if (!updated) {
    // The lock lapsed or was reassigned between the checks above and here.
    throw lockExpired();
  }

  const review = await reviewRepository.createReview({
    articleId: article._id,
    articleVersionId: article.currentVersionId,
    reviewerId: reviewer._id,
    decision: input.decision,
    overallFeedback: input.overallFeedback,
    inlineComments: input.inlineComments,
  });

  await articleRepository.setLastReviewId(article._id, review._id);

  await recordAudit({
    actorId: reviewer._id,
    action: DECISION_AUDIT_ACTION[input.decision],
    targetType: 'ARTICLE',
    targetId: article._id,
    metadata: { decision: input.decision, reviewId: review.id as string, newStatus: nextStatus },
  });

  logger.info(
    `Article ${articleId} reviewed by ${reviewer.id as string}: ${input.decision} → ${nextStatus}.`,
  );

  return toReviewDto(review);
}

/**
 * Administrative reassignment (docs/API.md §13, docs/PRD.md §19.3).
 *
 * Overrides any existing lock and hands the article to another reviewer. The
 * override is audited (docs/SECURITY.md §8).
 */
export async function reassignReview(
  admin: UserDocument,
  articleId: string,
  input: ReassignReviewInput,
): Promise<ClaimedArticleDto> {
  const article = await loadArticle(articleId);

  if (!Types.ObjectId.isValid(input.reviewerId)) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      reviewerId: 'Choose a valid reviewer.',
    });
  }

  const target = await findUserById(input.reviewerId);

  if (!target || target.role !== 'REVIEWER' || target.accountStatus !== 'ACTIVE') {
    throw ApiError.validation('Please correct the highlighted fields.', {
      reviewerId: 'That user is not an active reviewer.',
    });
  }

  if (article.authorId.toString() === (target.id as string)) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      reviewerId: 'An author cannot review their own article.',
    });
  }

  // Reassignment only makes sense for an article that is actually in the
  // review workflow. An article whose author is revising it after
  // CHANGES_REQUESTED must not be dragged back to UNDER_REVIEW, which would
  // strand the revision; REJECTED, APPROVED and the drafting states are
  // outside review altogether.
  if (!articleRepository.REASSIGNABLE_STATUSES.includes(article.status as ArticleStatus)) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article is not currently in the review workflow, so it cannot be reassigned.',
    );
  }

  const previousReviewerId = article.review?.reviewerId?.toString() ?? null;
  const now = new Date();

  const updated = await articleRepository.reassignClaim({
    articleId: article._id,
    reviewerId: target._id,
    now,
    lockExpiresAt: lockExpiry(now),
  });

  if (!updated) {
    // Lost a race: the article left a reassignable state in between.
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_INVALID_STATE,
      'This article is not currently in the review workflow, so it cannot be reassigned.',
    );
  }

  await recordAudit({
    actorId: admin._id,
    action: 'REVIEW_CLAIM_REASSIGNED',
    targetType: 'ARTICLE',
    targetId: article._id,
    metadata: { previousReviewerId, newReviewerId: target.id as string },
  });

  logger.info(`Article ${articleId} reassigned to reviewer ${target.id as string}.`);
  return buildClaimedArticle(updated, now);
}
