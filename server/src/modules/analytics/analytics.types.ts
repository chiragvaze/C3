import type { ArticleAuthorDto, ArticleStatus } from '../articles/article.types.js';

/**
 * Analytics contracts (docs/API.md §7, §8, §13; Phase 10 decisions BD-10,
 * BD-11).
 *
 * Nothing here carries a viewer identity. `viewerUserId`,
 * `anonymousVisitorKey`, `sessionKey`, `identityKey` and `bucketStart` exist
 * only inside `article_view_events` and have no path into any response
 * (docs/SECURITY.md §19).
 */

/** The result of a view ping. Deliberately carries no count. */
export interface RecordViewResultDto {
  recorded: boolean;
}

/** One article's figures, as its author sees them. */
export interface AuthorAnalyticsRowDto {
  id: string;
  title: string;
  slug: string;
  publishedAt: string | null;
  views: number;
  likes: number;
  comments: number;
  reposts: number;
}

export interface AnalyticsTotalsDto {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalReposts: number;
  publishedArticles: number;
}

export interface AuthorAnalyticsResult {
  totals: AnalyticsTotalsDto;
  articles: AuthorAnalyticsRowDto[];
  total: number;
  page: number;
  limit: number;
}

/** Platform figures for an Admin (decision BD-11 — no moderation counts). */
export interface AdminOverviewDto {
  totalUsers: number;
  totalPublishedArticles: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalReposts: number;
}

export interface AdminAnalyticsRowDto extends AuthorAnalyticsRowDto {
  status: ArticleStatus;
  author: ArticleAuthorDto | null;
}

export interface AdminAnalyticsResult {
  articles: AdminAnalyticsRowDto[];
  total: number;
  page: number;
  limit: number;
}

/** One article's stored counters measured against its interaction records. */
export interface CounterReconciliationDto {
  articleId: string;
  stored: { likeCount: number; commentCount: number; repostCount: number };
  actual: { likeCount: number; commentCount: number; repostCount: number };
  drift: { likeCount: number; commentCount: number; repostCount: number };
  inSync: boolean;
  corrected: boolean;
}
