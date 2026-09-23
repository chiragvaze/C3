import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { logger } from '../../utils/logger.js';
import type { UserDocument } from '../users/user.model.js';
import { findByIds as findUsersByIds } from '../users/user.repository.js';
import * as articleRepository from '../articles/article.repository.js';
import * as interactionRepository from '../interactions/interaction.repository.js';
import { loadInteractableArticle } from '../interactions/interaction.service.js';
import * as commentRepository from './comment.repository.js';
import { toCommentDto } from './comment.dto.js';
import type { CommentDocument } from './comment.model.js';
import type { CommentDto, CommentListResult, CommentThreadDto } from './comment.types.js';
import type {
  CreateCommentInput,
  ListCommentsInput,
  UpdateCommentInput,
} from './comment.validation.js';

/**
 * Comment rules (docs/PRD.md §25, docs/USER-FLOWS.md §16, docs/UI-UX.md §11).
 *
 * Threads are two levels deep: a top-level comment and one level of reply.
 * Replying to a reply attaches the new comment to the same top-level parent
 * rather than nesting further (Phase 8 decision A2), so `parentCommentId`
 * never points at another reply and no third level can exist.
 */

/**
 * Resolve the authors of a batch of comments in one query (Phase 15).
 *
 * Previously issued one `findById` per unique author — on a busy thread with
 * many distinct commenters, a query per author. `findByIds` runs a single
 * `$in` query instead, the same batching idiom used for article authors in
 * `article.service.ts`.
 */
async function loadAuthors(comments: CommentDocument[]): Promise<Map<string, UserDocument>> {
  const ids = [...new Set(comments.map((comment) => comment.authorId.toString()))].map(
    (id) => new Types.ObjectId(id),
  );
  const authors = await findUsersByIds(ids);

  return new Map(authors.map((author) => [author.id as string, author]));
}

/**
 * Resolve the top-level comment a new reply belongs to.
 *
 * Returns `null` for a top-level comment. Throws when the parent is missing,
 * belongs to a different article, or has been removed — a reply must attach to
 * something a reader can actually see.
 */
async function resolveParent(
  articleId: Types.ObjectId,
  parentCommentId: string | null | undefined,
): Promise<Types.ObjectId | null> {
  if (!parentCommentId) return null;

  const parent = await commentRepository.findCommentById(parentCommentId);

  if (!parent) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      parentCommentId: 'That comment no longer exists.',
    });
  }

  if (parent.articleId.toString() !== articleId.toString()) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      parentCommentId: 'That comment belongs to a different article.',
    });
  }

  if (parent.deleted) {
    throw new ApiError(
      409,
      ERROR_CODES.COMMENT_DELETED,
      'That comment has been removed, so it cannot be replied to.',
    );
  }

  // The flattening rule: a reply to a reply joins the same thread rather than
  // starting a third level.
  return parent.parentCommentId ?? parent._id;
}

/**
 * Post a comment or a reply (docs/USER-FLOWS.md §16).
 *
 * An author may comment on their own article — the documentation states
 * self-action prohibitions where it wants them and states none here.
 */
export async function createComment(
  user: UserDocument,
  articleId: string,
  input: CreateCommentInput,
): Promise<CommentDto> {
  const article = await loadInteractableArticle(articleId);
  const parentCommentId = await resolveParent(article._id, input.parentCommentId);

  const comment = await commentRepository.createComment({
    articleId: article._id,
    authorId: user._id,
    parentCommentId,
    content: input.content,
  });

  await articleRepository.incrementEngagement(article._id, 'commentCount', 1);

  logger.info(`Comment ${comment.id as string} posted on article ${articleId}.`);

  return toCommentDto({
    comment,
    author: user,
    viewerId: user.id as string,
    likedCommentIds: new Set(),
  });
}

/**
 * Edit your own comment (docs/PRD.md §25).
 *
 * Ownership is part of the update filter, so another user's comment matches
 * nothing rather than relying on a check that has already been read
 * (docs/SECURITY.md §7).
 */
export async function updateComment(
  user: UserDocument,
  commentId: string,
  input: UpdateCommentInput,
): Promise<CommentDto> {
  const existing = await commentRepository.findCommentById(commentId);

  if (!existing) {
    throw new ApiError(404, ERROR_CODES.COMMENT_NOT_FOUND, 'Comment not found.');
  }

  if (existing.authorId.toString() !== (user.id as string)) {
    throw ApiError.forbidden('You can only edit your own comments.');
  }

  if (existing.deleted) {
    throw new ApiError(
      409,
      ERROR_CODES.COMMENT_DELETED,
      'This comment has been removed and can no longer be edited.',
    );
  }

  const updated = await commentRepository.updateOwnComment({
    commentId: existing._id,
    authorId: user._id,
    content: input.content,
    now: new Date(),
  });

  if (!updated) {
    // Lost a race with a delete.
    throw new ApiError(
      409,
      ERROR_CODES.COMMENT_DELETED,
      'This comment has been removed and can no longer be edited.',
    );
  }

  return toCommentDto({
    comment: updated,
    author: user,
    viewerId: user.id as string,
    likedCommentIds: new Set(),
  });
}

/**
 * Soft-delete your own comment (docs/DATABASE.md §17).
 *
 * The record survives as a tombstone so replies keep their thread. The comment
 * count is decremented exactly once: `deleted: false` is inside the update
 * filter, so a second delete matches nothing and cannot decrement again
 * (Phase 8 decision A5).
 */
export async function deleteComment(user: UserDocument, commentId: string): Promise<void> {
  const existing = await commentRepository.findCommentById(commentId);

  if (!existing) {
    throw new ApiError(404, ERROR_CODES.COMMENT_NOT_FOUND, 'Comment not found.');
  }

  if (existing.authorId.toString() !== (user.id as string)) {
    throw ApiError.forbidden('You can only delete your own comments.');
  }

  const deleted = await commentRepository.softDeleteOwnComment({
    commentId: existing._id,
    authorId: user._id,
    now: new Date(),
  });

  if (!deleted) {
    // Already removed by a concurrent request; the end state is what the
    // caller wanted, but no counter may move a second time.
    return;
  }

  await articleRepository.incrementEngagement(existing.articleId, 'commentCount', -1);

  logger.info(`Comment ${commentId} removed by its author.`);
}

/**
 * The discussion on an article (docs/API.md §6).
 *
 * Readable by anyone who can read the article. Top-level comments are
 * paginated; each carries its replies, which are fetched for the whole page in
 * one query rather than one per comment.
 */
export async function listComments(
  articleId: string,
  viewer: UserDocument | undefined,
  query: ListCommentsInput,
): Promise<CommentListResult> {
  const article = await loadInteractableArticle(articleId);

  const [{ comments: topLevel, total }, totalComments] = await Promise.all([
    commentRepository.listTopLevelComments(article._id, {
      page: query.page,
      limit: query.limit,
    }),
    // Threads are what gets paginated, but a reader counting the discussion
    // counts contributions — replies included.
    commentRepository.countLiveComments(article._id),
  ]);

  const replies = await commentRepository.listRepliesFor(topLevel.map((comment) => comment._id));

  const all = [...topLevel, ...replies];
  const authors = await loadAuthors(all);

  const likedCommentIds = viewer
    ? await interactionRepository.findLikedCommentIds(
        viewer._id,
        all.map((comment) => comment._id),
      )
    : null;

  const viewerId = viewer ? (viewer.id as string) : null;

  const build = (comment: CommentDocument): CommentDto =>
    toCommentDto({
      comment,
      author: authors.get(comment.authorId.toString()) ?? null,
      viewerId,
      likedCommentIds,
    });

  const repliesByParent = new Map<string, CommentDto[]>();
  for (const reply of replies) {
    const key = reply.parentCommentId?.toString() ?? '';
    const bucket = repliesByParent.get(key) ?? [];
    bucket.push(build(reply));
    repliesByParent.set(key, bucket);
  }

  const threads: CommentThreadDto[] = topLevel.map((comment) => ({
    ...build(comment),
    replies: repliesByParent.get(comment.id as string) ?? [],
  }));

  return { comments: threads, total, totalComments, page: query.page, limit: query.limit };
}
