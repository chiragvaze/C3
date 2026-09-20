import { request, apiClient } from '../../services/apiClient';
import type { Category } from '../articles/article.types';

/** Category following (docs/API.md §10). */

export function followCategory(categoryId: string): Promise<{ following: boolean }> {
  return request<{ following: boolean }>(`/categories/${encodeURIComponent(categoryId)}/follow`, {
    method: 'POST',
  });
}

export function unfollowCategory(categoryId: string): Promise<{ following: boolean }> {
  return request<{ following: boolean }>(`/categories/${encodeURIComponent(categoryId)}/follow`, {
    method: 'DELETE',
  });
}

export function fetchFollowedCategories(signal?: AbortSignal): Promise<{ categories: Category[] }> {
  return apiClient.get<{ categories: Category[] }>(
    '/me/followed-categories',
    signal ? { signal } : {},
  );
}
