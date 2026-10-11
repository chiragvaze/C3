import type { Types } from 'mongoose';
import { ReviewModel, type ReviewDocument } from './review.model.js';
import type { InlineCommentDto, ReviewDecision } from './review.types.js';

/**
 * Persistence for `reviews`.
 *
 * Deliberately offers no update or delete: submitted reviews are append-only
 * review history (docs/PRD.md §20).
 */

export function createReview(data: {
  articleId: Types.ObjectId;
  articleVersionId: Types.ObjectId;
  reviewerId: Types.ObjectId;
  decision: ReviewDecision;
  overallFeedback: string;
  inlineComments: InlineCommentDto[];
}): Promise<ReviewDocument> {
  return ReviewModel.create(data);
}

/** Which of these articles a reviewer has submitted a review for. */
export async function findReviewerArticleIds(
  reviewerId: Types.ObjectId,
  articleIds: Types.ObjectId[],
): Promise<Types.ObjectId[]> {
  if (articleIds.length === 0) return [];
  return ReviewModel.distinct('articleId', {
    reviewerId,
    articleId: { $in: articleIds },
  }).exec() as Promise<Types.ObjectId[]>;
}

export function findReviewsForArticle(articleId: Types.ObjectId): Promise<ReviewDocument[]> {
  return ReviewModel.find({ articleId }).sort({ createdAt: -1 }).exec();
}

export function findReviewsByReviewer(reviewerId: Types.ObjectId): Promise<ReviewDocument[]> {
  return ReviewModel.find({ reviewerId }).sort({ createdAt: -1 }).limit(100).exec();
}

/**
 * Has any review been written against this exact version?
 *
 * This is the authority for version immutability: a version a reviewer has
 * judged can never be written to again (docs/DATABASE.md §4, docs/PRD.md §18).
 * Scoped by `articleId` so the query rides the documented
 * `articleId + createdAt` index rather than scanning the collection.
 */
export async function existsReviewForVersion(
  articleId: Types.ObjectId,
  articleVersionId: Types.ObjectId,
): Promise<boolean> {
  const existing = await ReviewModel.exists({ articleId, articleVersionId }).exec();
  return existing !== null;
}
