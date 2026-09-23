import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';
import {
  ARTICLE_STATUSES,
  FEATURED_NOMINATION_STATUSES,
  type ArticleStatus,
  type FeaturedNominationStatus,
} from './article.types.js';

/**
 * `articles` collection (docs/DATABASE.md §3).
 *
 * The document carries no body: content lives in `article_versions`, and
 * `currentVersionId` points at the version in play.
 *
 * The `engagement`, `viewStats` and `removal` sub-documents are declared so the
 * stored shape matches the documented model, but nothing writes to them yet —
 * they belong to Phases 8, 10 and 11.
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
      // The administrator who scheduled the article. The scheduler publishes
      // with no human present, and audit records require a real actor, so the
      // person whose decision the job is carrying out is retained here rather
      // than inventing a synthetic system account (docs/DATABASE.md §3, §14).
      scheduledBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },

    featured: {
      isFeatured: { type: Boolean, default: false },
      featuredAt: { type: Date, default: null },
      featuredBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      // Featured is a two-step editorial decision: a reviewer nominates, an
      // administrator approves (docs/PRD.md §21, docs/USER-FLOWS.md §13).
      // `nominationStatus` is the state of that first step and is independent
      // of `isFeatured`, which only an administrator may set.
      nominationStatus: {
        type: String,
        enum: FEATURED_NOMINATION_STATUSES,
        default: 'NONE' satisfies FeaturedNominationStatus,
      },
      nominatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      nominatedAt: { type: Date, default: null },
    },

    // --- Phase 8: social interactions -------------------------------------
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

// --- Phase 15: reviewer queue (docs/PRD.md §43 — "efficient reviewer queue
// queries") -------------------------------------------------------------
// `findClaimableArticles` filters on `status` and sorts by `updatedAt`
// ascending (oldest-submitted-first). `{status, createdAt}` above cannot
// serve that sort — different field, and the query needs the update time,
// not when the draft was first created. Without this index, measured
// against 1,000 claimable articles: a blocking in-memory SORT stage examined
// all 1,000 matching documents before returning the 100-row page. With it,
// the index itself returns rows in the needed order, so the scan can stop as
// soon as 100 matching rows are found rather than materializing the whole
// backlog first (docs/TESTING.md's query-count guard does not cover this —
// it is a plan-shape improvement, not a query-count one).
articleSchema.index({ status: 1, updatedAt: 1 });

// The public "latest published" listing sorts newest-first, so the index is
// descending on the publication date. `status + createdAt` cannot serve it:
// that would order articles by when the draft was started, not when it was
// published (docs/DATABASE.md §16).
articleSchema.index({ status: 1, 'publication.publishedAt': -1 });

// --- Phase 9: discovery ------------------------------------------------
// `sort=popular` and `sort=discussed` on Explore (docs/DATABASE.md §16,
// Phase 9 decision BD-9/§5).
articleSchema.index({ status: 1, 'engagement.likeCount': -1 });
articleSchema.index({ status: 1, 'engagement.commentCount': -1 });
// The `?tag=` filter on Explore.
articleSchema.index({ tagIds: 1, status: 1, 'publication.publishedAt': -1 });
// Title search (Phase 9 decision BD-3). Author/username/category/tag matches
// resolve to ids first and are matched explicitly — see
// `discovery/discovery.repository.ts` — so no further text index is needed.
articleSchema.index({ title: 'text' });

// --- Phase 10: analytics -----------------------------------------------
// The Admin analytics table orders by lifetime views (docs/API.md §13).
// Unfiltered by status on purpose: an unpublished article keeps the views it
// earned, and the table shows every article with its status.
articleSchema.index({ 'viewStats.totalViews': -1 });

export type ArticleSchemaType = InferSchemaType<typeof articleSchema>;
export type ArticleDocument = HydratedDocument<ArticleSchemaType>;

export const ArticleModel: Model<ArticleSchemaType> = model<ArticleSchemaType>(
  'Article',
  articleSchema,
  'articles',
);
