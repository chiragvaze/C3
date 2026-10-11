import { apiClient, request } from '../../services/apiClient';
import type { ArticleStatus } from '../articles/article.types';
import type { AdminArticle, AdminArticleListResponse } from './publishing.types';

/**
 * Typed access to the publishing endpoints (docs/API.md §5).
 *
 * Every one of these is authorised again on the server; nothing here is a
 * security control (docs/SECURITY.md §1).
 */

/** Publish now. No body: the server derives the target state. */
export function publishArticle(id: string): Promise<{ article: AdminArticle }> {
  return request<{ article: AdminArticle }>(`/articles/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
  });
}

export function unpublishArticle(id: string): Promise<{ article: AdminArticle }> {
  return request<{ article: AdminArticle }>(`/articles/${encodeURIComponent(id)}/unpublish`, {
    method: 'POST',
  });
}

/** `scheduledAt` is a full ISO-8601 instant, including the caller's offset. */
export function scheduleArticle(
  id: string,
  scheduledAt: string,
): Promise<{ article: AdminArticle }> {
  return request<{ article: AdminArticle }>(`/articles/${encodeURIComponent(id)}/schedule`, {
    method: 'POST',
    body: { scheduledAt },
  });
}

export function cancelSchedule(id: string): Promise<{ article: AdminArticle }> {
  return request<{ article: AdminArticle }>(`/articles/${encodeURIComponent(id)}/schedule/cancel`, {
    method: 'POST',
  });
}

/**
 * The featured decision.
 *
 * A reviewer sending `true` nominates; an administrator sending `true`
 * features. A reviewer may not send `false` — the server refuses it
 * (docs/PRD.md §21).
 */
export function setFeatured(id: string, featured: boolean): Promise<{ article: AdminArticle }> {
  return request<{ article: AdminArticle }>(`/articles/${encodeURIComponent(id)}/featured`, {
    method: 'PATCH',
    body: { featured },
  });
}

export function fetchAdminArticles(
  params: { status?: ArticleStatus | undefined; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AdminArticleListResponse> {
  const query = new URLSearchParams();
  if (params.status) query.set('status', params.status);
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.limit !== undefined) query.set('limit', String(params.limit));

  const suffix = query.toString();
  return apiClient.get<AdminArticleListResponse>(
    `/admin/articles${suffix ? `?${suffix}` : ''}`,
    signal ? { signal } : {},
  );
}

/**
 * Approved or scheduled articles for a reviewer with publishing permission
 * (docs/SECURITY.md §6.3). Everyone else receives 403.
 */
export function fetchPublishable(
  status: 'APPROVED' | 'SCHEDULED',
  signal?: AbortSignal,
): Promise<AdminArticleListResponse> {
  return apiClient.get<AdminArticleListResponse>(
    `/reviews/publishable?status=${status}&limit=50`,
    signal ? { signal } : {},
  );
}

/** Articles a reviewer has nominated and an administrator has not yet judged. */
export function fetchNominations(signal?: AbortSignal): Promise<AdminArticleListResponse> {
  return apiClient.get<AdminArticleListResponse>('/reviews/nominations', signal ? { signal } : {});
}
