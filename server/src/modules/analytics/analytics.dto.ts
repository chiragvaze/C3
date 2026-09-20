import type { ArticleDocument } from '../articles/article.model.js';
import type { UserDocument } from '../users/user.model.js';
import { toArticleAuthor } from '../articles/article.dto.js';
import type { ArticleStatus } from '../articles/article.types.js';
import type { AdminAnalyticsRowDto, AuthorAnalyticsRowDto } from './analytics.types.js';

/**
 * Explicit document → DTO mapping (docs/CODING-RULES.md §8).
 *
 * Built field by field from a fixed list, like every other DTO in the
 * project. A view event never reaches this file at all, so no viewer
 * identity can leak through analytics however the article document grows.
 */

function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function viewsOf(article: ArticleDocument): number {
  return article.viewStats?.totalViews ?? 0;
}

export function toAuthorAnalyticsRow(article: ArticleDocument): AuthorAnalyticsRowDto {
  return {
    id: article.id as string,
    title: article.title,
    slug: article.slug,
    publishedAt: isoOrNull(article.publication?.publishedAt),
    views: viewsOf(article),
    likes: article.engagement?.likeCount ?? 0,
    comments: article.engagement?.commentCount ?? 0,
    reposts: article.engagement?.repostCount ?? 0,
  };
}

/**
 * An Admin row: the author row plus the status and the author's public
 * identity. `toArticleAuthor` is the Phase 7 mapping, which has never carried
 * an email address (docs/SECURITY.md §19).
 */
export function toAdminAnalyticsRow(
  article: ArticleDocument,
  author: UserDocument | null,
): AdminAnalyticsRowDto {
  return {
    ...toAuthorAnalyticsRow(article),
    status: article.status as ArticleStatus,
    author: toArticleAuthor(author),
  };
}
