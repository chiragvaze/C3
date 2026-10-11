import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import { findById as findUserById, findByIds as findUsersByIds } from '../users/user.repository.js';
import * as articleRepository from '../articles/article.repository.js';
import { findCategoriesByIds } from '../categories/category.service.js';
import type { CategoryDocument } from '../categories/category.model.js';
import type { ArticleDocument } from '../articles/article.model.js';
import type { ArticleVersionDocument } from '../articles/articleVersion.model.js';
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
import { anchorInlineComment, indexDocument } from './inlineAnchor.js';
import type { TipTapNode } from '../articles/tiptapContent.js';
import type { InlineCommentDto } from './review.types.js';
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

/**
 * Build queue-item DTOs for a batch of articles in a fixed number of queries
 * (Phase 15, docs/PRD.md §43 — "efficient reviewer queue queries").
 *
 * Previously each article looked up its own author and category, so the
 * queue cost `1 + 2×articles.length` queries; batched here to `1 + 2`
 * regardless of how many articles are in the queue, the same idiom
 * `article.service.ts`'s `buildPublicSummaries` already established.
 */
async function toQueueItems(articles: ArticleDocument[], now: Date): Promise<ReviewQueueItemDto[]> {
  const authorIds = [...new Set(articles.map((article) => article.authorId.toString()))].map(
    (id) => new Types.ObjectId(id),
  );
  const categoryIds = [
    ...new Set(
      articles
        .map((article) => article.categoryId)
        .filter((id): id is Types.ObjectId => id !== null && id !== undefined)
        .map((id) => id.toString()),
    ),
  ].map((id) => new Types.ObjectId(id));

  const [authors, categories] = await Promise.all([
    findUsersByIds(authorIds),
    findCategoriesByIds(categoryIds),
  ]);

  const authorById = new Map(authors.map((author) => [author.id as string, author]));
  const categoryById = new Map(categories.map((category) => [category.id as string, category]));

  return articles.map((article) => buildQueueItem(article, now, authorById, categoryById));
}

function buildQueueItem(
  article: ArticleDocument,
  now: Date,
  authorById: Map<string, UserDocument>,
  categoryById: Map<string, CategoryDocument>,
): ReviewQueueItemDto {
  const author = authorById.get(article.authorId.toString()) ?? null;
  const category = article.categoryId
    ? (categoryById.get(article.categoryId.toString()) ?? null)
    : null;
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

/**
 * Build review DTOs for a batch of reviews in a fixed number of queries
 * (Phase 15). Same rationale as `toQueueItems` above: each review previously
 * looked up its own reviewer and version, costing `2×reviews.length` queries.
 */
async function toReviewDtos(reviews: ReviewDocument[]): Promise<ReviewDto[]> {
  const reviewerIds = [...new Set(reviews.map((review) => review.reviewerId.toString()))].map(
    (id) => new Types.ObjectId(id),
  );
  const versionIds = [...new Set(reviews.map((review) => review.articleVersionId.toString()))].map(
    (id) => new Types.ObjectId(id),
  );

  const [reviewers, versions] = await Promise.all([
    findUsersByIds(reviewerIds),
    articleRepository.findVersionsByIds(versionIds),
  ]);

  const reviewerById = new Map(reviewers.map((reviewer) => [reviewer.id as string, reviewer]));
  const versionById = new Map(versions.map((version) => [version.id as string, version]));

  return reviews.map((review) => buildReviewDto(review, reviewerById, versionById));
}

function buildReviewDto(
  review: ReviewDocument,
  reviewerById: Map<string, UserDocument>,
  versionById: Map<string, ArticleVersionDocument>,
): ReviewDto {
  const reviewer = reviewerById.get(review.reviewerId.toString()) ?? null;
  // The version number is derived, not stored: docs/PRD.md §20 requires review
  // history to record which version was judged, and a raw ObjectId cannot be
  // shown to a reader.
  const version = versionById.get(review.articleVersionId.toString()) ?? null;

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
      quotePrefix: comment.quotePrefix ?? '',
      quoteSuffix: comment.quoteSuffix ?? '',
      comment: comment.comment,
      errorType: comment.errorType,
    })),
    createdAt: (review.createdAt as Date).toISOString(),
  };
}

/** Single-review convenience wrapper — one submit/reassignment response, not a list. */
async function toReviewDto(review: ReviewDocument): Promise<ReviewDto> {
  const [dto] = await toReviewDtos([review]);
  return dto as ReviewDto;
}

/** The reviewer queue (docs/PRD.md §19.1, §43). */
export async function listAvailable(reviewer: UserDocument): Promise<ReviewQueueItemDto[]> {
  const now = new Date();
  const articles = await articleRepository.findClaimableArticles(reviewer._id, now);
  return toQueueItems(articles, now);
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

/** Batched sibling of `buildClaimedArticle`, for the reviewer's own locked-article list. */
async function buildClaimedArticles(
  articles: ArticleDocument[],
  now: Date,
): Promise<ClaimedArticleDto[]> {
  const versionIds = articles
    .map((article) => article.currentVersionId)
    .filter((id): id is Types.ObjectId => id !== null && id !== undefined);

  const [bases, versions] = await Promise.all([
    toQueueItems(articles, now),
    articleRepository.findVersionsByIds(versionIds),
  ]);

  const versionById = new Map(versions.map((version) => [version.id as string, version]));

  return articles.map((article, index) => {
    const base = bases[index] as ReviewQueueItemDto;
    const version = article.currentVersionId
      ? (versionById.get(article.currentVersionId.toString()) ?? null)
      : null;

    return {
      ...base,
      claimedAt: (article.review?.claimedAt ?? now).toISOString(),
      lockExpiresAt: (article.review?.lockExpiresAt ?? now).toISOString(),
      versionNumber: version?.versionNumber ?? 0,
      content: version?.content ?? null,
    };
  });
}

async function buildClaimedArticle(
  article: ArticleDocument,
  now: Date,
): Promise<ClaimedArticleDto> {
  const [claimed] = await buildClaimedArticles([article], now);
  return claimed as ClaimedArticleDto;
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

  const [current, reviewDtos] = await Promise.all([
    buildClaimedArticles(locked, now),
    toReviewDtos(reviews),
  ]);

  return { current, reviews: reviewDtos };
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
  return toReviewDtos(reviews);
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
/**
 * Validate each inline comment against the reviewed version and attach the
 * server-derived context (docs/DATABASE.md §5). Offsets the client sent are
 * kept only once the text they enclose matches what the reviewer selected.
 */
async function anchorInlineComments(
  versionId: Types.ObjectId,
  input: SubmitReviewInput,
): Promise<InlineCommentDto[]> {
  if (input.inlineComments.length === 0) return [];

  const version = await articleRepository.findVersionById(versionId);
  if (!version) throw ApiError.notFound('Article not found.');

  const index = indexDocument(version.content as TipTapNode);
  const fields: Record<string, string> = {};

  const anchored = input.inlineComments.map((comment, position) => {
    const result = anchorInlineComment(index, comment);
    if (!result.ok) {
      fields[`inlineComments.${String(position)}`] = result.reason;
      return null;
    }
    return { ...comment, quotePrefix: result.quotePrefix, quoteSuffix: result.quoteSuffix };
  });

  if (Object.keys(fields).length > 0) {
    throw ApiError.validation('One or more inline comments no longer match the article.', fields);
  }

  return anchored as InlineCommentDto[];
}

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

  // Every inline comment must point at real text in the version being judged.
  // Checked before the decision is applied, so a rejected comment leaves the
  // article and its lock exactly as they were.
  const inlineComments = await anchorInlineComments(article.currentVersionId, input);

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
    inlineComments,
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
