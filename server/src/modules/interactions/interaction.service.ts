import type { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import type { UserDocument } from '../users/user.model.js';
import * as articleRepository from '../articles/article.repository.js';
import * as commentRepository from '../comments/comment.repository.js';
import type { ArticleDocument } from '../articles/article.model.js';
import { PUBLIC_STATUS } from '../articles/articleState.js';
import * as interactionRepository from './interaction.repository.js';
import type { ToggleResultDto, ViewerInteractionDto } from './interaction.types.js';

/**
 * Engagement rules (docs/PRD.md §23, §24, docs/USER-FLOWS.md §15, §17, §18).
 *
 * Every counter move is tied to an interaction record that actually changed:
 * the repository reports `changed`, and only then does a counter shift. A
 * duplicate submission therefore returns the right state without counting
 * twice.
 */

/**
 * Load an article that may be interacted with.
 *
 * Only a published article qualifies. Anything else is indistinguishable from
 * a missing one, matching the public read path so an unpublished article
 * cannot be probed through an interaction endpoint (docs/USER-FLOWS.md §25).
 */
export async function loadInteractableArticle(articleId: string): Promise<ArticleDocument> {
  const article = await articleRepository.findArticleById(articleId);

  if (!article) {
    throw ApiError.notFound('Article not found.');
  }

  if (article.status !== PUBLIC_STATUS) {
    throw new ApiError(
      409,
      ERROR_CODES.ARTICLE_NOT_INTERACTABLE,
      'This article is not published, so it cannot be interacted with.',
    );
  }

  return article;
}

/**
 * Like or unlike an article (docs/PRD.md §23.1).
 *
 * An author may like their own article: the documentation states self-action
 * prohibitions where it wants them (review claiming, featured nomination) and
 * states none here.
 */
export async function toggleArticleLike(
  user: UserDocument,
  articleId: string,
): Promise<ToggleResultDto> {
  const article = await loadInteractableArticle(articleId);

  const outcome = await interactionRepository.toggleArticleLike(article._id, user._id);

  const count = outcome.changed
    ? await articleRepository.incrementEngagement(article._id, 'likeCount', outcome.active ? 1 : -1)
    : (article.engagement?.likeCount ?? 0);

  return { active: outcome.active, count };
}

/** Repost or un-repost an article (docs/PRD.md §23.2). */
export async function toggleRepost(
  user: UserDocument,
  articleId: string,
): Promise<ToggleResultDto> {
  const article = await loadInteractableArticle(articleId);

  const outcome = await interactionRepository.toggleRepost(article._id, user._id);

  const count = outcome.changed
    ? await articleRepository.incrementEngagement(
        article._id,
        'repostCount',
        outcome.active ? 1 : -1,
      )
    : (article.engagement?.repostCount ?? 0);

  return { active: outcome.active, count };
}

/**
 * Save or unsave an article (docs/PRD.md §24).
 *
 * Bookmarks are private: there is no public count and no public listing, so
 * this returns only whether the caller's own bookmark now exists.
 */
export async function toggleBookmark(
  user: UserDocument,
  articleId: string,
): Promise<{ active: boolean }> {
  const article = await loadInteractableArticle(articleId);

  const outcome = await interactionRepository.toggleBookmark(article._id, user._id);

  return { active: outcome.active };
}

/**
 * Like or unlike a comment (docs/PRD.md §25).
 *
 * A deleted comment is a tombstone, not content, so it cannot be liked.
 */
export async function toggleCommentLike(
  user: UserDocument,
  commentId: string,
): Promise<ToggleResultDto> {
  const comment = await commentRepository.findCommentById(commentId);

  if (!comment) {
    throw new ApiError(404, ERROR_CODES.COMMENT_NOT_FOUND, 'Comment not found.');
  }

  if (comment.deleted) {
    throw new ApiError(409, ERROR_CODES.COMMENT_DELETED, 'This comment has been removed.');
  }

  // The comment's article must still be readable, so engagement cannot
  // continue on a thread the public can no longer reach.
  await loadInteractableArticle(comment.articleId.toString());

  const outcome = await interactionRepository.toggleCommentLike(comment._id, user._id);

  const count = outcome.changed
    ? await commentRepository.incrementLikeCount(comment._id, outcome.active ? 1 : -1)
    : comment.likeCount;

  return { active: outcome.active, count };
}

/**
 * The caller's interaction state across a page of articles.
 *
 * Three queries for the whole page rather than three per article.
 */
export async function buildViewerStateMap(
  viewer: UserDocument | undefined,
  articleIds: Types.ObjectId[],
): Promise<Map<string, ViewerInteractionDto> | null> {
  if (!viewer) return null;

  const state = await interactionRepository.findViewerArticleState(viewer._id, articleIds);
  const map = new Map<string, ViewerInteractionDto>();

  for (const id of articleIds) {
    const key = id.toString();
    map.set(key, {
      liked: state.liked.has(key),
      bookmarked: state.bookmarked.has(key),
      reposted: state.reposted.has(key),
    });
  }

  return map;
}

/** Interaction state for a single article. */
export async function buildViewerState(
  viewer: UserDocument | undefined,
  articleId: Types.ObjectId,
): Promise<ViewerInteractionDto | null> {
  const map = await buildViewerStateMap(viewer, [articleId]);
  return map?.get(articleId.toString()) ?? null;
}
