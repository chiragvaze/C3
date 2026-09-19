/**
 * Comment contracts (docs/DATABASE.md §6, docs/API.md §6, docs/UI-UX.md §11).
 */

/**
 * Comment author identity.
 *
 * The same shape as an article's author block: name, username, photo and
 * whether the account has been archived. Never an email address
 * (docs/SECURITY.md §19).
 */
export interface CommentAuthorDto {
  id: string;
  fullName: string;
  username: string;
  profilePhoto: string | null;
  /** Archived accounts keep their comments and read "Former Member". */
  isFormerMember: boolean;
}

/**
 * A comment as any reader sees it.
 *
 * A deleted comment is returned as a tombstone: `deleted` is true, `content`
 * is empty and `author` is null, so the thread keeps its shape without
 * disclosing what was withdrawn (docs/UI-UX.md §11).
 */
export interface CommentDto {
  id: string;
  articleId: string;
  parentCommentId: string | null;
  author: CommentAuthorDto | null;
  content: string;
  edited: boolean;
  editedAt: string | null;
  likeCount: number;
  deleted: boolean;
  createdAt: string;
  /** Whether the calling user has liked it; null for an anonymous reader. */
  viewerHasLiked: boolean | null;
  /** True when the calling user may edit or delete it. */
  viewerIsAuthor: boolean;
}

/** A top-level comment with its replies (threads are two levels deep). */
export interface CommentThreadDto extends CommentDto {
  replies: CommentDto[];
}

export interface CommentListResult {
  comments: CommentThreadDto[];
  /** Top-level comments, which is what the page size applies to. */
  total: number;
  /**
   * Every comment still standing on the article, replies included.
   *
   * Distinct from `total`: pagination counts threads, but a reader counting
   * the discussion counts contributions. This is the number that matches the
   * article's `engagement.commentCount`.
   */
  totalComments: number;
  page: number;
  limit: number;
}
