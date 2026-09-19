import { apiClient, request } from '../../services/apiClient';
import type { ClaimedArticle, Review, ReviewQueueItem, SubmitReviewPayload } from './review.types';

/** Typed access to the documented review endpoints (docs/API.md §4, §13). */

export function fetchAvailable(signal?: AbortSignal): Promise<{ articles: ReviewQueueItem[] }> {
  return apiClient.get<{ articles: ReviewQueueItem[] }>(
    '/reviews/available',
    signal ? { signal } : {},
  );
}

export function fetchMine(
  signal?: AbortSignal,
): Promise<{ current: ClaimedArticle[]; reviews: Review[] }> {
  return apiClient.get<{ current: ClaimedArticle[]; reviews: Review[] }>(
    '/reviews/my',
    signal ? { signal } : {},
  );
}

export function claimArticle(articleId: string): Promise<{ article: ClaimedArticle }> {
  return request<{ article: ClaimedArticle }>(`/reviews/${encodeURIComponent(articleId)}/claim`, {
    method: 'POST',
  });
}

export function releaseArticle(articleId: string): Promise<{ message: string }> {
  return request<{ message: string }>(`/reviews/${encodeURIComponent(articleId)}/release`, {
    method: 'POST',
  });
}

export function fetchArticleReviews(
  articleId: string,
  signal?: AbortSignal,
): Promise<{ reviews: Review[] }> {
  return apiClient.get<{ reviews: Review[] }>(
    `/reviews/${encodeURIComponent(articleId)}`,
    signal ? { signal } : {},
  );
}

export function submitReview(
  articleId: string,
  payload: SubmitReviewPayload,
): Promise<{ review: Review }> {
  return request<{ review: Review }>(`/reviews/${encodeURIComponent(articleId)}`, {
    method: 'POST',
    body: payload,
  });
}
