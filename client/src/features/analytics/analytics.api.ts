import { apiClient, request } from '../../services/apiClient';
import type {
  AdminAnalyticsResponse,
  AdminOverview,
  AuthorAnalyticsResponse,
  RecordViewResult,
} from './analytics.types';

/** Typed access to the documented analytics endpoints (docs/API.md §7, §8, §13). */

function buildQuery(params: { page?: number; limit?: number }): string {
  const query = new URLSearchParams();
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.limit !== undefined) query.set('limit', String(params.limit));

  const suffix = query.toString();
  return suffix ? `?${suffix}` : '';
}

/**
 * Record a view (docs/API.md §7).
 *
 * Takes no body and returns no count — whether the view was deduplicated is
 * all the server reports, and an article's view total is never public
 * (docs/PRD.md §4).
 */
export function recordView(articleId: string): Promise<RecordViewResult> {
  return request<RecordViewResult>(`/articles/${encodeURIComponent(articleId)}/view`, {
    method: 'POST',
  });
}

/** The signed-in author's own analytics (docs/API.md §8). */
export function fetchOwnAnalytics(
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AuthorAnalyticsResponse> {
  return apiClient.get<AuthorAnalyticsResponse>(
    `/me/analytics${buildQuery(params)}`,
    signal ? { signal } : {},
  );
}

/** Platform totals, Admin only (docs/API.md §13). */
export function fetchAdminOverview(signal?: AbortSignal): Promise<{ overview: AdminOverview }> {
  return apiClient.get<{ overview: AdminOverview }>(
    '/admin/analytics/overview',
    signal ? { signal } : {},
  );
}

/** The Admin per-article table, most-viewed first (docs/API.md §13). */
export function fetchAdminArticleAnalytics(
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AdminAnalyticsResponse> {
  return apiClient.get<AdminAnalyticsResponse>(
    `/admin/analytics/articles${buildQuery(params)}`,
    signal ? { signal } : {},
  );
}
