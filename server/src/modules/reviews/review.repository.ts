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

export function findReviewsForArticle(articleId: Types.ObjectId): Promise<ReviewDocument[]> {
  return ReviewModel.find({ articleId }).sort({ createdAt: -1 }).exec();
}

export function findReviewsByReviewer(reviewerId: Types.ObjectId): Promise<ReviewDocument[]> {
  return ReviewModel.find({ reviewerId }).sort({ createdAt: -1 }).limit(100).exec();
}
