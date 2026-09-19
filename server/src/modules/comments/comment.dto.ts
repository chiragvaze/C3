import type { CommentDocument } from './comment.model.js';
import type { UserDocument } from '../users/user.model.js';
import type { CommentAuthorDto, CommentDto } from './comment.types.js';

/**
 * Explicit document → DTO mapping (docs/CODING-RULES.md §8).
 *
 * A deleted comment never carries its former content or its author through
 * this boundary: the tombstone exists to keep the thread intact, not to keep
 * publishing what was withdrawn (docs/UI-UX.md §11).
 */

export function toCommentAuthor(author: UserDocument | null): CommentAuthorDto | null {
  if (!author) return null;

  return {
    id: author.id as string,
    fullName: author.profile.fullName,
    username: author.profile.username,
    profilePhoto: author.profile.profilePhoto ?? null,
    // An archived account keeps its comments and is shown as a former member
    // (Phase 8 decision A13, docs/PRD.md §29).
    isFormerMember: author.accountStatus === 'ARCHIVED',
  };
}

export function toCommentDto(params: {
  comment: CommentDocument;
  author: UserDocument | null;
  viewerId: string | null;
  likedCommentIds: Set<string> | null;
}): CommentDto {
  const { comment, author, viewerId, likedCommentIds } = params;
  const id = comment.id as string;
  const isDeleted = comment.deleted;

  return {
    id,
    articleId: comment.articleId.toString(),
    parentCommentId: comment.parentCommentId ? comment.parentCommentId.toString() : null,
    author: isDeleted ? null : toCommentAuthor(author),
    content: isDeleted ? '' : comment.content,
    edited: isDeleted ? false : comment.edited,
    editedAt: !isDeleted && comment.editedAt ? comment.editedAt.toISOString() : null,
    likeCount: comment.likeCount,
    deleted: isDeleted,
    createdAt: (comment.createdAt as Date).toISOString(),
    viewerHasLiked: likedCommentIds === null ? null : likedCommentIds.has(id),
    viewerIsAuthor: !isDeleted && viewerId !== null && comment.authorId.toString() === viewerId,
  };
}
