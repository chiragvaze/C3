import { Schema, model, type HydratedDocument, type InferSchemaType, type Model } from 'mongoose';

/**
 * `comments` collection (docs/DATABASE.md §6).
 *
 * Comments are plain text. `docs/PRD.md` §15.1 scopes rich text to *articles*;
 * nothing gives a comment structured content, so `content` is a string and is
 * rendered as text — there is no markup for a browser to execute
 * (docs/SECURITY.md §9).
 *
 * Deletion is soft (docs/DATABASE.md §17): the record survives as a tombstone
 * so a reply thread is not silently rewritten, and the UI shows
 * "Comment removed" (docs/UI-UX.md §11).
 *
 * Threads are two levels deep — a top-level comment and one level of reply.
 * A reply to a reply is attached to the same top-level comment by the service,
 * so `parentCommentId` always points at a top-level comment or is null.
 */

/** Undocumented; see the Phase 8 report. Long enough for a real discussion. */
export const COMMENT_MAX_LENGTH = 2000;

const commentSchema = new Schema(
  {
    articleId: { type: Schema.Types.ObjectId, ref: 'Article', required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    // Null for a top-level comment; otherwise the top-level comment this reply
    // belongs to. Never points at another reply.
    parentCommentId: { type: Schema.Types.ObjectId, ref: 'Comment', default: null },

    content: { type: String, required: true, trim: true, maxlength: COMMENT_MAX_LENGTH },

    edited: { type: Boolean, default: false },
    editedAt: { type: Date, default: null },

    likeCount: { type: Number, default: 0, min: 0 },

    deleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Indexes per docs/DATABASE.md §16.
commentSchema.index({ articleId: 1, createdAt: 1 });
commentSchema.index({ articleId: 1, parentCommentId: 1, createdAt: 1 });

export type CommentSchemaType = InferSchemaType<typeof commentSchema>;
export type CommentDocument = HydratedDocument<CommentSchemaType>;

export const CommentModel: Model<CommentSchemaType> = model<CommentSchemaType>(
  'Comment',
  commentSchema,
  'comments',
);
