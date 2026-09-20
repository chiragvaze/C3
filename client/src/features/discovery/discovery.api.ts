import { apiClient } from '../../services/apiClient';
import type { PublicArticleListResponse } from '../articles/article.types';
import type { ExploreSort, UserSearchResponse } from './discovery.types';

/** Typed access to the documented discovery endpoints (docs/API.md §15). */

function buildQuery(params: object): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params) as [string, string | number | undefined][]) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `?${suffix}` : '';
}

export interface ExploreParams {
  q?: string;
  category?: string;
  tag?: string;
  sort?: ExploreSort;
  page?: number;
  limit?: number;
}

export function fetchExplore(
  params: ExploreParams = {},
  signal?: AbortSignal,
): Promise<PublicArticleListResponse> {
  return apiClient.get<PublicArticleListResponse>(
    `/explore${buildQuery(params)}`,
    signal ? { signal } : {},
  );
}

export interface PageParams {
  page?: number;
  limit?: number;
}

export function fetchTrending(
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<PublicArticleListResponse> {
  return apiClient.get<PublicArticleListResponse>(
    `/trending${buildQuery(params)}`,
    signal ? { signal } : {},
  );
}

export function fetchFeatured(
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<PublicArticleListResponse> {
  return apiClient.get<PublicArticleListResponse>(
    `/featured${buildQuery(params)}`,
    signal ? { signal } : {},
  );
}

/** The signed-in reader's personalized feed (docs/API.md §15). */
export function fetchFeed(
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<PublicArticleListResponse> {
  return apiClient.get<PublicArticleListResponse>(
    `/me/feed${buildQuery(params)}`,
    signal ? { signal } : {},
  );
}

/** Public user search by name or username. Never returns an email. */
export function searchUsers(
  q: string,
  params: PageParams = {},
  signal?: AbortSignal,
): Promise<UserSearchResponse> {
  return apiClient.get<UserSearchResponse>(
    `/users/search${buildQuery({ q, ...params })}`,
    signal ? { signal } : {},
  );
}
