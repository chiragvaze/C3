import { MongoServerError } from 'mongodb';
import type { Model, Types } from 'mongoose';
import {
  ArticleLikeModel,
  BookmarkModel,
  CommentLikeModel,
  RepostModel,
} from './interaction.model.js';
import type { ToggleOutcome } from './interaction.types.js';

/**
 * Persistence for the four interaction collections (docs/DATABASE.md §7).
 *
 * Every filter is built explicitly from ObjectIds; no caller-supplied object
 * reaches a query (docs/SECURITY.md §16).
 */

const MONGO_DUPLICATE_KEY = 11000;

/**
 * Toggle one interaction on or off.
 *
 * Deliberately not a read-then-write. The sequence is:
 *
 *   1. try to delete the record — if one went, the interaction was on and is
 *      now off;
 *   2. otherwise insert — if the insert lands, it is now on;
 *   3. if the insert hits the unique index, another request created the same
 *      record a moment earlier. The interaction is on, but *this* call did not
 *      change anything.
 *
 * `changed` is what the caller uses to decide whether a counter may move, so a
 * duplicate submission is idempotent: the state is correct and the count is
 * not touched twice (docs/PRD.md §23.1, docs/CODING-RULES.md §15).
 */
async function toggle<T>(
  interactionModel: Model<T>,
  filter: Record<string, Types.ObjectId>,
): Promise<ToggleOutcome> {
  const removed = await interactionModel.deleteOne(filter).exec();

  if (removed.deletedCount === 1) {
    return { active: false, changed: true };
  }

  try {
    await interactionModel.create(filter);
    return { active: true, changed: true };
  } catch (error) {
    if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
      // Lost a race with an identical request. The unique index did its job.
      return { active: true, changed: false };
    }
    throw error;
  }
}

export function toggleArticleLike(
  articleId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<ToggleOutcome> {
  return toggle(ArticleLikeModel, { articleId, userId });
}

export function toggleCommentLike(
  commentId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<ToggleOutcome> {
  return toggle(CommentLikeModel, { commentId, userId });
}

export function toggleRepost(
  articleId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<ToggleOutcome> {
  return toggle(RepostModel, { articleId, userId });
}

export function toggleBookmark(
  articleId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<ToggleOutcome> {
  return toggle(BookmarkModel, { articleId, userId });
}

/**
 * Which of these articles the user has interacted with.
 *
 * One query per interaction type for the whole page, never one per article:
 * a list endpoint that looked each article up individually would reintroduce
 * the N+1 pattern docs/PRD.md §43 asks to avoid.
 */
async function articleIdsFor<T>(
  interactionModel: Model<T>,
  userId: Types.ObjectId,
  articleIds: Types.ObjectId[],
): Promise<Set<string>> {
  if (articleIds.length === 0) return new Set();

  const records = await interactionModel
    .find({ userId, articleId: { $in: articleIds } })
    .select('articleId')
    .lean()
    .exec();

  return new Set(
    (records as unknown as { articleId: Types.ObjectId }[]).map((record) =>
      record.articleId.toString(),
    ),
  );
}

export interface ViewerArticleState {
  liked: Set<string>;
  bookmarked: Set<string>;
  reposted: Set<string>;
}

/** All three interaction sets for one viewer, in three queries total. */
export async function findViewerArticleState(
  userId: Types.ObjectId,
  articleIds: Types.ObjectId[],
): Promise<ViewerArticleState> {
  const [liked, bookmarked, reposted] = await Promise.all([
    articleIdsFor(ArticleLikeModel, userId, articleIds),
    articleIdsFor(BookmarkModel, userId, articleIds),
    articleIdsFor(RepostModel, userId, articleIds),
  ]);

  return { liked, bookmarked, reposted };
}

/** Comments in this set that the viewer has liked. */
export async function findLikedCommentIds(
  userId: Types.ObjectId,
  commentIds: Types.ObjectId[],
): Promise<Set<string>> {
  if (commentIds.length === 0) return new Set();

  const records = await CommentLikeModel.find({ userId, commentId: { $in: commentIds } })
    .select('commentId')
    .lean()
    .exec();

  return new Set(
    (records as unknown as { commentId: Types.ObjectId }[]).map((record) =>
      record.commentId.toString(),
    ),
  );
}

export interface PaginationOptions {
  page: number;
  limit: number;
}

/** Article ids this user has bookmarked, newest first (docs/PRD.md §24). */
export async function listBookmarkedArticleIds(
  userId: Types.ObjectId,
  options: PaginationOptions,
): Promise<{ articleIds: Types.ObjectId[]; total: number }> {
  const filter = { userId };

  const [records, total] = await Promise.all([
    BookmarkModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .select('articleId')
      .lean()
      .exec(),
    BookmarkModel.countDocuments(filter).exec(),
  ]);

  return {
    articleIds: (records as unknown as { articleId: Types.ObjectId }[]).map(
      (record) => record.articleId,
    ),
    total,
  };
}

/** Article ids this user has reposted, newest first. */
export async function listRepostedArticleIds(
  userId: Types.ObjectId,
  options: PaginationOptions,
): Promise<{ articleIds: Types.ObjectId[]; total: number }> {
  const filter = { userId };

  const [records, total] = await Promise.all([
    RepostModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .select('articleId')
      .lean()
      .exec(),
    RepostModel.countDocuments(filter).exec(),
  ]);

  return {
    articleIds: (records as unknown as { articleId: Types.ObjectId }[]).map(
      (record) => record.articleId,
    ),
    total,
  };
}
