import { apiClient, request } from '../../services/apiClient';
import type {
  ArticleDetail,
  ArticleListResponse,
  ArticleVersion,
  Category,
  SaveArticlePayload,
  Tag,
} from './article.types';

/** Typed access to the documented article endpoints (docs/API.md §3, §9). */

export function createArticle(payload: SaveArticlePayload): Promise<{ article: ArticleDetail }> {
  return request<{ article: ArticleDetail }>('/articles', { method: 'POST', body: payload });
}

export function updateArticle(
  id: string,
  payload: SaveArticlePayload,
  signal?: AbortSignal,
): Promise<{ article: ArticleDetail }> {
  return request<{ article: ArticleDetail }>(`/articles/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    ...(signal ? { signal } : {}),
  });
}

export function deleteArticle(id: string): Promise<{ message: string }> {
  return request<{ message: string }>(`/articles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

/** Workflow transitions. The server derives the target state; none is sent. */
export function submitArticle(id: string): Promise<{ article: ArticleDetail }> {
  return request<{ article: ArticleDetail }>(`/articles/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
  });
}

export function withdrawArticle(id: string): Promise<{ article: ArticleDetail }> {
  return request<{ article: ArticleDetail }>(`/articles/${encodeURIComponent(id)}/withdraw`, {
    method: 'POST',
  });
}

export function createVersion(id: string): Promise<{ version: ArticleVersion }> {
  return request<{ version: ArticleVersion }>(`/articles/${encodeURIComponent(id)}/versions`, {
    method: 'POST',
  });
}

export function fetchArticleBySlug(
  slug: string,
  signal?: AbortSignal,
): Promise<{ article: ArticleDetail }> {
  return apiClient.get<{ article: ArticleDetail }>(
    `/articles/${encodeURIComponent(slug)}`,
    signal ? { signal } : {},
  );
}

export function fetchMyArticles(
  status: string | undefined,
  signal?: AbortSignal,
): Promise<ArticleListResponse> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiClient.get<ArticleListResponse>(`/me/articles${query}`, signal ? { signal } : {});
}

export function fetchVersions(
  id: string,
  signal?: AbortSignal,
): Promise<{ versions: ArticleVersion[] }> {
  return apiClient.get<{ versions: ArticleVersion[] }>(
    `/articles/${encodeURIComponent(id)}/versions`,
    signal ? { signal } : {},
  );
}

export function fetchCategories(signal?: AbortSignal): Promise<{ categories: Category[] }> {
  return apiClient.get<{ categories: Category[] }>('/categories', signal ? { signal } : {});
}

export function fetchTags(signal?: AbortSignal): Promise<{ tags: Tag[] }> {
  return apiClient.get<{ tags: Tag[] }>('/tags', signal ? { signal } : {});
}

export function createTag(name: string): Promise<{ tag: Tag }> {
  return request<{ tag: Tag }>('/tags', { method: 'POST', body: { name } });
}
