import type { ArticleDocument } from '../articles/article.model.js';
import type { UserDocument } from '../users/user.model.js';
import type { RemovalRequestDocument } from './removalRequest.model.js';

/** Removal-request DTO, shared by the author's own view and the admin queue. */

export interface RemovalRequestArticleDto {
  id: string;
  title: string;
  slug: string;
  status: string;
}

export interface RemovalRequestRequesterDto {
  id: string;
  fullName: string;
  username: string;
}

export interface RemovalRequestDto {
  id: string;
  status: string;
  reason: string;
  adminComment: string | null;
  article: RemovalRequestArticleDto | null;
  requester: RemovalRequestRequesterDto | null;
  createdAt: string;
  resolvedAt: string | null;
}

function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function toRemovalRequestDto(
  request: RemovalRequestDocument,
  article: ArticleDocument | null,
  requester: UserDocument | null,
): RemovalRequestDto {
  return {
    id: request.id as string,
    status: request.status,
    reason: request.reason,
    adminComment: request.adminComment ?? null,
    article: article
      ? {
          id: article.id as string,
          title: article.title,
          slug: article.slug,
          status: article.status,
        }
      : null,
    requester: requester
      ? {
          id: requester.id as string,
          fullName: requester.profile.fullName,
          username: requester.profile.username,
        }
      : null,
    createdAt: (request.createdAt as Date).toISOString(),
    resolvedAt: isoOrNull(request.resolvedAt),
  };
}
