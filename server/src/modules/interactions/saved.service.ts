import type { UserDocument } from '../users/user.model.js';
import * as articleRepository from '../articles/article.repository.js';
import { buildPublicSummaries } from '../articles/article.service.js';
import type { PublicArticleListResult } from '../articles/article.service.js';
import * as interactionRepository from './interaction.repository.js';
import type { SavedListInput } from './interaction.validation.js';

/**
 * Saved Articles (docs/PRD.md §24, docs/API.md §8).
 *
 * Private by construction: the user is resolved from the session and is never
 * read from a path or query parameter, so there is no request shape that asks
 * for somebody else's saved list.
 */

/**
 * The caller's saved articles, newest save first.
 *
 * Only published articles are returned. A bookmark outlives an unpublication —
 * the record is not deleted — but the article itself must not resurface in a
 * private list while the public cannot reach it, or Saved Articles would
 * become a way to keep reading withdrawn content.
 *
 * `total` counts bookmarks, not visible articles, so a page may contain fewer
 * items than `limit` when some bookmarked articles are no longer published.
 */
export async function listSavedArticles(
  user: UserDocument,
  query: SavedListInput,
): Promise<PublicArticleListResult> {
  const { articleIds, total } = await interactionRepository.listBookmarkedArticleIds(user._id, {
    page: query.page,
    limit: query.limit,
  });

  const articles = await articleRepository.findPublishedByIds(articleIds);

  return {
    articles: await buildPublicSummaries(articles, user),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * A user's reposts, for their public profile (docs/PRD.md §23.2).
 *
 * A repost references the original article rather than copying it, so the
 * summaries built here carry the original author's attribution untouched.
 */
export async function listRepostedArticles(
  targetUserId: string,
  viewer: UserDocument | undefined,
  query: SavedListInput,
): Promise<PublicArticleListResult> {
  const id = articleRepository.toObjectId(targetUserId);

  if (!id) {
    return { articles: [], total: 0, page: query.page, limit: query.limit };
  }

  const { articleIds, total } = await interactionRepository.listRepostedArticleIds(id, {
    page: query.page,
    limit: query.limit,
  });

  const articles = await articleRepository.findPublishedByIds(articleIds);

  return {
    articles: await buildPublicSummaries(articles, viewer),
    total,
    page: query.page,
    limit: query.limit,
  };
}
