import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';
import { ARTICLE_STATUSES, type ArticleStatus } from './article.types.js';

/**
 * `articles` collection (docs/DATABASE.md §3).
 *
 * The document carries no body: content lives in `article_versions`, and
 * `currentVersionId` points at the version in play.
 *
 * The `review`, `publication`, `featured`, `engagement`, `viewStats` and
 * `removal` sub-documents are declared so the stored shape matches the
 * documented model, but nothing in this phase writes to them — they belong to
 * Phases 5, 7, 8 and 10.
 */
const articleSchema = new Schema(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 240 },

    currentVersionId: { type: Schema.Types.ObjectId, ref: 'ArticleVersion', default: null },

    categoryId: { type: Schema.Types.ObjectId, ref: 'Category', default: null },
    tagIds: { type: [Schema.Types.ObjectId], ref: 'Tag', default: [] },

    status: {
      type: String,
      enum: ARTICLE_STATUSES,
      required: true,
      default: 'DRAFT' satisfies ArticleStatus,
    },

    // --- Phase 5: reviewer claiming -------------------------------------
    review: {
      reviewerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      claimedAt: { type: Date, default: null },
      lockExpiresAt: { type: Date, default: null },
      lastReviewId: { type: Schema.Types.ObjectId, ref: 'Review', default: null },
    },

    // --- Phase 7: publishing --------------------------------------------
    publication: {
      scheduledAt: { type: Date, default: null },
      publishedAt: { type: Date, default: null },
      unpublishedAt: { type: Date, default: null },
    },

    featured: {
      isFeatured: { type: Boolean, default: false },
      featuredAt: { type: Date, default: null },
      featuredBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },

    // --- Phase 8: social interactions ------------------------------------
    engagement: {
      likeCount: { type: Number, default: 0, min: 0 },
      commentCount: { type: Number, default: 0, min: 0 },
      repostCount: { type: Number, default: 0, min: 0 },
      shareCount: { type: Number, default: 0, min: 0 },
    },

    // --- Phase 10: analytics ---------------------------------------------
    viewStats: {
      totalViews: { type: Number, default: 0, min: 0 },
    },

    // --- Phase 11: removal requests ---------------------------------------
    removal: {
      removalRequested: { type: Boolean, default: false },
      removalRequestId: { type: Schema.Types.ObjectId, ref: 'RemovalRequest', default: null },
    },
  },
  { timestamps: true },
);

// Indexes per docs/DATABASE.md §16.
articleSchema.index({ slug: 1 }, { unique: true });
articleSchema.index({ authorId: 1, status: 1 });
articleSchema.index({ status: 1, createdAt: -1 });
articleSchema.index({ status: 1, 'publication.scheduledAt': 1 });
articleSchema.index({ categoryId: 1, status: 1, createdAt: -1 });
articleSchema.index({ 'review.reviewerId': 1, status: 1 });

export type ArticleSchemaType = InferSchemaType<typeof articleSchema>;
export type ArticleDocument = HydratedDocument<ArticleSchemaType>;

export const ArticleModel: Model<ArticleSchemaType> = model<ArticleSchemaType>(
  'Article',
  articleSchema,
  'articles',
);
