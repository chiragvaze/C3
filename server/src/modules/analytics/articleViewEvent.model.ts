import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';
import { VIEW_EVENT_RETENTION_SECONDS } from './analytics.constants.js';

/**
 * `article_view_events` collection (docs/DATABASE.md §13).
 *
 * The raw view stream. It exists to make deduplication possible and to keep
 * the documented event record; it is never read by any API — every analytics
 * figure is served from counters on `articles` (Phase 10 decision BD-10/BD-11),
 * and no field here is ever serialised into a response.
 */
const articleViewEventSchema = new Schema(
  {
    articleId: { type: Schema.Types.ObjectId, ref: 'Article', required: true },

    // Exactly one of these two identifies the reader. Both are private: they
    // are never exposed through any endpoint (docs/SECURITY.md §19).
    viewerUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    anonymousVisitorKey: { type: String, default: null },

    // Documented in docs/DATABASE.md §13 and declared so the stored shape
    // matches the model. Deduplication is by identity and time window, so a
    // separate per-session key would add nothing and nothing writes it — the
    // same treatment `users.followedCategories[]` gets (Phase 9 decision BD-1).
    sessionKey: { type: String, default: null },

    // --- deduplication (Phase 10 decision BD-6) ---------------------------
    // The minimum addition beyond the documented fields. `identityKey` is the
    // single value the unique index can key on regardless of whether the
    // reader was signed in; `bucketStart` quantises time so two simultaneous
    // requests compute the same value and collide on the index instead of
    // both counting. Neither carries an IP address or a fingerprint.
    identityKey: { type: String, required: true },
    bucketStart: { type: Date, required: true },

    timestamp: { type: Date, required: true, default: () => new Date() },
  },
  // No `timestamps` option: docs/DATABASE.md §13 names one time field, and a
  // second one recording the same instant would be noise.
  { timestamps: false },
);

/**
 * The deduplication guarantee (docs/PRD.md §28, decision BD-3).
 *
 * Unique, so two concurrent requests for the same reader, article and window
 * cannot both insert: the loser gets a duplicate-key error and counts
 * nothing. This index *is* the anti-inflation rule — application code only
 * reports what the database decided.
 */
articleViewEventSchema.index({ articleId: 1, identityKey: 1, bucketStart: 1 }, { unique: true });

/** Per-article reads of the stream, newest first. */
articleViewEventSchema.index({ articleId: 1, timestamp: -1 });

/**
 * Retention (decision BD-7): MongoDB expires events 90 days after they are
 * recorded. `articles.viewStats.totalViews` is never decremented by this —
 * it is the lifetime total and outlives the events it was built from.
 */
articleViewEventSchema.index(
  { timestamp: 1 },
  { expireAfterSeconds: VIEW_EVENT_RETENTION_SECONDS },
);

export type ArticleViewEventSchemaType = InferSchemaType<typeof articleViewEventSchema>;
export type ArticleViewEventDocument = HydratedDocument<ArticleViewEventSchemaType>;

export const ArticleViewEventModel: Model<ArticleViewEventSchemaType> =
  model<ArticleViewEventSchemaType>(
    'ArticleViewEvent',
    articleViewEventSchema,
    'article_view_events',
  );
