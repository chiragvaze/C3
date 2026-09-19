/** Comment contracts (docs/API.md §6). Mirrors the server DTOs. */

export interface CommentAuthor {
  id: string;
  fullName: string;
  username: string;
  profilePhoto: string | null;
  isFormerMember: boolean;
}

/**
 * A comment as any reader sees it.
 *
 * A removed comment arrives as a tombstone: `deleted` is true, `content` is
 * empty and `author` is null. The UI shows "Comment removed"
 * (docs/UI-UX.md §11).
 */
export interface Comment {
  id: string;
  articleId: string;
  parentCommentId: string | null;
  author: CommentAuthor | null;
  content: string;
  edited: boolean;
  editedAt: string | null;
  likeCount: number;
  deleted: boolean;
  createdAt: string;
  /** `null` for an anonymous reader. */
  viewerHasLiked: boolean | null;
  viewerIsAuthor: boolean;
}

/** A top-level comment with its replies. Threads are two levels deep. */
export interface CommentThread extends Comment {
  replies: Comment[];
}

export interface CommentListResponse {
  comments: CommentThread[];
  /** Top-level comments — what the page size applies to. */
  total: number;
  /** Every comment still standing, replies included. Matches the card count. */
  totalComments: number;
  page: number;
  limit: number;
}
