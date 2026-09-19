import { apiClient, request } from '../../services/apiClient';
import type { Comment, CommentListResponse } from './comment.types';

/** Typed access to the comment endpoints (docs/API.md §6). */

export function fetchComments(
  articleId: string,
  params: { page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<CommentListResponse> {
  const query = new URLSearchParams();
  if (params.page !== undefined) query.set('page', String(params.page));
  if (params.limit !== undefined) query.set('limit', String(params.limit));

  const suffix = query.toString();
  return apiClient.get<CommentListResponse>(
    `/articles/${encodeURIComponent(articleId)}/comments${suffix ? `?${suffix}` : ''}`,
    signal ? { signal } : {},
  );
}

/**
 * Post a comment, or a reply when `parentCommentId` is given.
 *
 * Replying to a reply is accepted: the server attaches it to the same
 * top-level comment rather than nesting a third level.
 */
export function createComment(
  articleId: string,
  content: string,
  parentCommentId?: string,
): Promise<{ comment: Comment }> {
  return request<{ comment: Comment }>(`/articles/${encodeURIComponent(articleId)}/comments`, {
    method: 'POST',
    body: parentCommentId ? { content, parentCommentId } : { content },
  });
}

export function updateComment(commentId: string, content: string): Promise<{ comment: Comment }> {
  return request<{ comment: Comment }>(`/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: { content },
  });
}

/** Soft deletion: the comment becomes a tombstone rather than vanishing. */
export function deleteComment(commentId: string): Promise<{ message: string }> {
  return request<{ message: string }>(`/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
  });
}
