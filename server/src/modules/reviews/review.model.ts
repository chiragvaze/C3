import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';
import { INLINE_ERROR_TYPES, REVIEW_DECISIONS } from './review.types.js';

/**
 * `reviews` collection (docs/DATABASE.md §5).
 *
 * A review is bound to the exact `articleVersionId` it was written against, so
 * feedback can never be silently re-pointed at different content.
 *
 * Reviews are append-only: no service or route updates one after creation, so
 * the recorded decision and feedback are a permanent part of review history
 * (docs/PRD.md §20). `updatedAt` is present because the documented schema
 * lists it, but nothing ever changes it.
 */
const inlineCommentSchema = new Schema(
  {
    // ProseMirror document offsets into the reviewed version's content.
    from: { type: Number, required: true, min: 0 },
    to: { type: Number, required: true, min: 0 },
    selectedText: { type: String, required: true, maxlength: 2000 },
    // Normalised text immediately before and after the passage, derived by the
    // server from the reviewed version (see `inlineAnchor.ts`). They let a
    // client re-find the passage in a later version, or tell that it is gone.
    // Empty on comments written before they existed.
    quotePrefix: { type: String, default: '', maxlength: 64 },
    quoteSuffix: { type: String, default: '', maxlength: 64 },
    comment: { type: String, required: true, maxlength: 2000 },
    errorType: { type: String, enum: INLINE_ERROR_TYPES, required: true },
  },
  { _id: false },
);

const reviewSchema = new Schema(
  {
    articleId: { type: Schema.Types.ObjectId, ref: 'Article', required: true },
    articleVersionId: { type: Schema.Types.ObjectId, ref: 'ArticleVersion', required: true },
    reviewerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    decision: { type: String, enum: REVIEW_DECISIONS, required: true },

    // Not `required`: Mongoose treats an empty string as missing, and an
    // approval needs no words. Where a reason *is* mandatory — rejecting or
    // requesting changes — the request schema enforces it, which is the layer
    // that knows the decision (docs/PRD.md §20).
    overallFeedback: { type: String, default: '', maxlength: 10_000 },
    inlineComments: { type: [inlineCommentSchema], default: [] },
  },
  { timestamps: true },
);

// Indexes per docs/DATABASE.md §16.
reviewSchema.index({ articleId: 1, createdAt: -1 });
reviewSchema.index({ reviewerId: 1, createdAt: -1 });

export type ReviewSchemaType = InferSchemaType<typeof reviewSchema>;
export type ReviewDocument = HydratedDocument<ReviewSchemaType>;

export const ReviewModel: Model<ReviewSchemaType> = model<ReviewSchemaType>(
  'Review',
  reviewSchema,
  'reviews',
);
