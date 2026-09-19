/**
 * Article enums exactly as documented in `docs/DATABASE.md` §3 and
 * `docs/ARCHITECTURE.md` §8. Do not rename or extend without updating the
 * documentation first.
 */
export const ARTICLE_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'CHANGES_REQUESTED',
  'RESUBMITTED',
  'REJECTED',
  'APPROVED',
  'SCHEDULED',
  'PUBLISHED',
  'UNPUBLISHED',
] as const;

export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

/**
 * Statuses in which the author may still freely edit or delete their own
 * article (docs/PRD.md §27 — "Author can freely edit/delete drafts").
 *
 * The transitions that introduce the other statuses belong to Phase 4 onwards.
 */
export const AUTHOR_EDITABLE_STATUSES: readonly ArticleStatus[] = ['DRAFT'];

export interface CategoryDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
}

export interface TagDto {
  id: string;
  name: string;
  slug: string;
  usageCount: number;
}

export interface ArticleVersionDto {
  id: string;
  versionNumber: number;
  title: string;
  /** Validated TipTap JSON. */
  content: unknown;
  categoryId: string | null;
  tagIds: string[];
  createdAt: string;
}

/** Summary shape for list views; deliberately omits the article body. */
export interface ArticleSummaryDto {
  id: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  category: CategoryDto | null;
  tags: TagDto[];
  createdAt: string;
  updatedAt: string;
}

/** Full article for the editor and preview, including the current content. */
export interface ArticleDetailDto extends ArticleSummaryDto {
  authorId: string;
  currentVersionId: string | null;
  versionNumber: number;
  content: unknown;
}
