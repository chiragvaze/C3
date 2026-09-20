import type { ArticleAuthor, ArticleStatus } from '../articles/article.types';

/**
 * Analytics contracts (docs/API.md §7, §8, §13). Mirrors the server DTOs.
 *
 * No shape here carries a viewer identity: views are reported as totals only,
 * never as the people behind them (docs/SECURITY.md §19).
 */

/** The result of a view ping. Deliberately carries no count. */
export interface RecordViewResult {
  recorded: boolean;
}

export interface AnalyticsRow {
  id: string;
  title: string;
  slug: string;
  publishedAt: string | null;
  views: number;
  likes: number;
  comments: number;
  reposts: number;
}

export interface AnalyticsTotals {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalReposts: number;
  publishedArticles: number;
}

export interface AuthorAnalyticsResponse {
  totals: AnalyticsTotals;
  articles: AnalyticsRow[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminOverview {
  totalUsers: number;
  totalPublishedArticles: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalReposts: number;
}

export interface AdminAnalyticsRow extends AnalyticsRow {
  status: ArticleStatus;
  author: ArticleAuthor | null;
}

export interface AdminAnalyticsResponse {
  articles: AdminAnalyticsRow[];
  total: number;
  page: number;
  limit: number;
}
