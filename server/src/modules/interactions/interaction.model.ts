import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * Interaction collections (docs/DATABASE.md §7).
 *
 * Four collections with the same shape — a target, a user and a timestamp —
 * each carrying a unique `(target, user)` index. That index is not an
 * optimisation: it is what makes "one like per user per article"
 * (docs/PRD.md §23.1) true at the database level rather than in application
 * code, and it is what the toggle in `interaction.repository.ts` relies on to
 * stay correct under concurrency.
 *
 * The schemas are built by a small factory because they are genuinely
 * identical; each model is still declared explicitly below so the collection
 * names stay greppable.
 */

type TargetField = 'articleId' | 'commentId';

function buildInteractionSchema(targetField: TargetField, targetRef: 'Article' | 'Comment') {
  const schema = new Schema(
    {
      [targetField]: { type: Schema.Types.ObjectId, ref: targetRef, required: true },
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    },
    // An interaction is created or removed, never edited, so there is nothing
    // for an `updatedAt` to describe.
    { timestamps: { createdAt: true, updatedAt: false } },
  );

  schema.index({ [targetField]: 1, userId: 1 }, { unique: true });

  return schema;
}

// --- article_likes ---------------------------------------------------------

const articleLikeSchema = buildInteractionSchema('articleId', 'Article');

export type ArticleLikeSchemaType = InferSchemaType<typeof articleLikeSchema>;
export type ArticleLikeDocument = HydratedDocument<ArticleLikeSchemaType>;

export const ArticleLikeModel: Model<ArticleLikeSchemaType> = model<ArticleLikeSchemaType>(
  'ArticleLike',
  articleLikeSchema,
  'article_likes',
);

// --- comment_likes ---------------------------------------------------------

const commentLikeSchema = buildInteractionSchema('commentId', 'Comment');

export type CommentLikeSchemaType = InferSchemaType<typeof commentLikeSchema>;
export type CommentLikeDocument = HydratedDocument<CommentLikeSchemaType>;

export const CommentLikeModel: Model<CommentLikeSchemaType> = model<CommentLikeSchemaType>(
  'CommentLike',
  commentLikeSchema,
  'comment_likes',
);

// --- reposts ---------------------------------------------------------------

const repostSchema = buildInteractionSchema('articleId', 'Article');

// A repost appears on its author's profile (docs/PRD.md §23.2), which reads
// newest-first by user.
repostSchema.index({ userId: 1, createdAt: -1 });

export type RepostSchemaType = InferSchemaType<typeof repostSchema>;
export type RepostDocument = HydratedDocument<RepostSchemaType>;

export const RepostModel: Model<RepostSchemaType> = model<RepostSchemaType>(
  'Repost',
  repostSchema,
  'reposts',
);

// --- bookmarks -------------------------------------------------------------

const bookmarkSchema = buildInteractionSchema('articleId', 'Article');

// Saved Articles reads newest-first by user (docs/PRD.md §24).
bookmarkSchema.index({ userId: 1, createdAt: -1 });

export type BookmarkSchemaType = InferSchemaType<typeof bookmarkSchema>;
export type BookmarkDocument = HydratedDocument<BookmarkSchemaType>;

export const BookmarkModel: Model<BookmarkSchemaType> = model<BookmarkSchemaType>(
  'Bookmark',
  bookmarkSchema,
  'bookmarks',
);
