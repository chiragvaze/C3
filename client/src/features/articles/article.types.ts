import type { JSONContent } from '@tiptap/react';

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

export interface ArticleSummary {
  id: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  category: Category | null;
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
}

export interface ArticleDetail extends ArticleSummary {
  authorId: string;
  currentVersionId: string | null;
  versionNumber: number;
  content: JSONContent | null;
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
