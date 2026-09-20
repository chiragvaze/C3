import { Types } from 'mongoose';
import { CommentModel, type CommentDocument } from './comment.model.js';

/**
 * Persistence for `comments`.
 *
 * Ownership lives inside the update filters rather than in an earlier read, so
 * a mismatched author changes nothing instead of relying on a check that has
 * already gone stale (docs/SECURITY.md §7).
 */

export function toObjectId(value: string): Types.ObjectId | null {
  return Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null;
}

export function findCommentById(commentId: string): Promise<CommentDocument | null> {
  const id = toObjectId(commentId);
  if (!id) return Promise.resolve(null);
  return CommentModel.findById(id).exec();
}

export function createComment(data: {
  articleId: Types.ObjectId;
  authorId: Types.ObjectId;
  parentCommentId: Types.ObjectId | null;
  content: string;
}): Promise<CommentDocument> {
  return CommentModel.create(data);
}

/**
 * Edit a comment, scoped to its author and to the not-deleted state.
 *
 * A deleted comment cannot be edited: the filter requires `deleted: false`, so
 * an edit racing a delete matches nothing rather than resurrecting content
 * behind a tombstone.
 */
export function updateOwnComment(params: {
  commentId: Types.ObjectId;
  authorId: Types.ObjectId;
  content: string;
  now: Date;
}): Promise<CommentDocument | null> {
  return CommentModel.findOneAndUpdate(
    { _id: params.commentId, authorId: params.authorId, deleted: false },
    {
      $set: {
        content: params.content,
        edited: true,
        editedAt: params.now,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Soft-delete a comment, scoped to its author.
 *
 * `deleted: false` is part of the filter, so a second delete matches nothing.
 * That is what stops a double submission from decrementing the article's
 * comment count twice (Phase 8 decision A5).
 */
export function softDeleteOwnComment(params: {
  commentId: Types.ObjectId;
  authorId: Types.ObjectId;
  now: Date;
}): Promise<CommentDocument | null> {
  return CommentModel.findOneAndUpdate(
    { _id: params.commentId, authorId: params.authorId, deleted: false },
    {
      $set: {
        deleted: true,
        deletedAt: params.now,
        // The text itself is cleared: a tombstone preserves the shape of the
        // thread, not the words the author withdrew.
        content: '',
      },
    },
    { new: true },
  ).exec();
}

/** Move a comment's like count, atomically (docs/CODING-RULES.md §15). */
export async function incrementLikeCount(
  commentId: Types.ObjectId,
  delta: number,
): Promise<number> {
  const updated = await CommentModel.findOneAndUpdate(
    { _id: commentId },
    { $inc: { likeCount: delta } },
    { new: true },
  ).exec();

  return updated?.likeCount ?? 0;
}

export interface PaginationOptions {
  page: number;
  limit: number;
}

/**
 * Top-level comments for an article, oldest first.
 *
 * Tombstones are included: docs/UI-UX.md §11 shows deleted comments as
 * "Comment removed", and dropping them would detach any replies beneath them.
 */
export async function listTopLevelComments(
  articleId: Types.ObjectId,
  options: PaginationOptions,
): Promise<{ comments: CommentDocument[]; total: number }> {
  const filter = { articleId, parentCommentId: null };

  const [comments, total] = await Promise.all([
    CommentModel.find(filter)
      .sort({ createdAt: 1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    CommentModel.countDocuments(filter).exec(),
  ]);

  return { comments, total };
}

/** Replies to a set of top-level comments, oldest first. */
export function listRepliesFor(parentIds: Types.ObjectId[]): Promise<CommentDocument[]> {
  if (parentIds.length === 0) return Promise.resolve([]);

  return CommentModel.find({ parentCommentId: { $in: parentIds } })
    .sort({ createdAt: 1 })
    .exec();
}

/** Live (non-deleted) comment count for an article — used by tests and checks. */
export function countLiveComments(articleId: Types.ObjectId): Promise<number> {
  return CommentModel.countDocuments({ articleId, deleted: false }).exec();
}

/**
 * Soft-delete a comment on an admin's authority, not its author's
 * (docs/PRD.md §25, Phase 11).
 *
 * Reached only from report resolution (`DELETE_CONTENT`), never from a
 * standalone admin delete route — moderation is tied to a specific report,
 * not a general "delete any comment" power. `deleted: false` in the filter
 * keeps this idempotent: resolving a report against an already-tombstoned
 * comment matches nothing and decrements nothing a second time.
 */
export function moderatorSoftDeleteComment(
  commentId: Types.ObjectId,
  now: Date,
): Promise<CommentDocument | null> {
  return CommentModel.findOneAndUpdate(
    { _id: commentId, deleted: false },
    { $set: { deleted: true, deletedAt: now, content: '' } },
    { new: true },
  ).exec();
}

/** A batch of comments by id, for the admin reports queue. */
export function findCommentsByIds(ids: Types.ObjectId[]): Promise<CommentDocument[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return CommentModel.find({ _id: { $in: ids } }).exec();
}
