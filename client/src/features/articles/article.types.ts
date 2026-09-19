import type { JSONContent } from '@tiptap/react';
import type { ArticleEngagement, ViewerInteraction } from '../engagement/engagement.types';

export type ArticleStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'RESUBMITTED'
  | 'REJECTED'
  | 'APPROVED'
  | 'SCHEDULED'
  | 'PUBLISHED'
  | 'UNPUBLISHED';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
  usageCount: number;
}

/** Publishing timestamps. Read-only for an author (docs/PRD.md §22). */
export interface Publication {
  scheduledAt: string | null;
  publishedAt: string | null;
  unpublishedAt: string | null;
}

export type FeaturedNominationStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'DECLINED';

export interface Featured {
  isFeatured: boolean;
  featuredAt: string | null;
  nominationStatus: FeaturedNominationStatus;
  nominatedAt: string | null;
}

export interface ArticleSummary {
  id: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  category: Category | null;
  tags: Tag[];
  publication: Publication;
  featured: Featured;
  createdAt: string;
  updatedAt: string;
}

export interface ArticleDetail extends ArticleSummary {
  authorId: string;
  currentVersionId: string | null;
  versionNumber: number;
  content: JSONContent | null;
}

/** Author identity beside an article. Never carries an email address. */
export interface ArticleAuthor {
  id: string;
  fullName: string;
  username: string;
  profilePhoto: string | null;
  isFormerMember: boolean;
}

/** A published article as anyone sees it (docs/UI-UX.md §5). */
export interface PublicArticleSummary {
  id: string;
  title: string;
  slug: string;
  category: Category | null;
  tags: Tag[];
  author: ArticleAuthor | null;
  publishedAt: string | null;
  excerpt: string;
  previewImageUrl: string | null;
  isFeatured: boolean;
  /** Public counts: no share count, no bookmark count (docs/PRD.md §24). */
  engagement: ArticleEngagement;
  /** The signed-in reader's own state; `null` when nobody is signed in. */
  viewer: ViewerInteraction | null;
}

export interface PublicArticleDetail extends PublicArticleSummary {
  content: JSONContent | null;
}

/**
 * The privileged half of a by-slug read.
 *
 * Present only when the signed-in caller is the article's author or an
 * administrator; `null` means this is a public read.
 */
export interface ArticleEditorial {
  status: ArticleStatus;
  currentVersionId: string | null;
  versionNumber: number;
  publication: Publication;
  featured: Featured;
}

export interface ArticleBySlugResponse {
  article: PublicArticleDetail;
  editorial: ArticleEditorial | null;
}

export interface PublicArticleListResponse {
  articles: PublicArticleSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface ArticleVersion {
  id: string;
  versionNumber: number;
  title: string;
  content: JSONContent;
  categoryId: string | null;
  tagIds: string[];
  createdAt: string;
}

export interface SaveArticlePayload {
  title?: string;
  content?: JSONContent;
  categoryId?: string | null;
  tagIds?: string[];
}

export interface ArticleListResponse {
  articles: ArticleSummary[];
  total: number;
  page: number;
  limit: number;
}
