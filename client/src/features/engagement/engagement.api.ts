import { apiClient, request } from '../../services/apiClient';
import type { PublicArticleListResponse } from '../articles/article.types';
import type { BookmarkResult, ReportReason, ReportResult, ToggleResult } from './engagement.types';

/**
 * Typed access to the engagement endpoints (docs/API.md §6, §7).
 *
 * Every toggle is a bodyless POST: whether the call creates or removes the
 * interaction is decided by the server from what is stored, never sent by the
 * client. Each returns the confirmed state, so the UI renders what the server
 * says rather than what it guessed.
 */

export function toggleArticleLike(articleId: string): Promise<ToggleResult> {
  return request<ToggleResult>(`/articles/${encodeURIComponent(articleId)}/like`, {
    method: 'POST',
  });
}

export function toggleRepost(articleId: string): Promise<ToggleResult> {
  return request<ToggleResult>(`/articles/${encodeURIComponent(articleId)}/repost`, {
    method: 'POST',
  });
}

export function toggleBookmark(articleId: string): Promise<BookmarkResult> {
  return request<BookmarkResult>(`/articles/${encodeURIComponent(articleId)}/bookmark`, {
    method: 'POST',
  });
}

export function toggleCommentLike(commentId: string): Promise<ToggleResult> {
  return request<ToggleResult>(`/comments/${encodeURIComponent(commentId)}/like`, {
    method: 'POST',
  });
}

export function reportArticle(
  articleId: string,
  reason: ReportReason,
): Promise<{ report: ReportResult }> {
  return request<{ report: ReportResult }>(`/articles/${encodeURIComponent(articleId)}/report`, {
    method: 'POST',
    body: { reason },
  });
}

export function reportComment(
  commentId: string,
  reason: ReportReason,
): Promise<{ report: ReportResult }> {
  return request<{ report: ReportResult }>(`/comments/${encodeURIComponent(commentId)}/report`, {
    method: 'POST',
    body: { reason },
  });
}

/** The caller's own saved articles (docs/API.md §8). */
export function fetchSavedArticles(
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<PublicArticleListResponse> {
  const query = new URLSearchParams();
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.limit !== undefined) query.set('limit', String(params.limit));

  const suffix = query.toString();
  return apiClient.get<PublicArticleListResponse>(
    `/me/saved${suffix ? `?${suffix}` : ''}`,
    signal ? { signal } : {},
  );
}
