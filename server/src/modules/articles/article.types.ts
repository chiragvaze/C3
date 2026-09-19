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
 * Statuses in which the author may still edit their own article.
 *
 * `DRAFT` is free editing (docs/PRD.md §27). `CHANGES_REQUESTED` is the
 * revision window (docs/USER-FLOWS.md §9) and carries an extra condition the
 * service enforces: the version a reviewer judged is immutable, so the author
 * must cut a new version before the editor opens.
 */
export const AUTHOR_EDITABLE_STATUSES: readonly ArticleStatus[] = ['DRAFT', 'CHANGES_REQUESTED'];

/**
 * Statuses in which the author may delete their own article outright.
 *
 * Deliberately narrower than the editable set: docs/PRD.md §27 permits free
 * deletion of *drafts* only. Once an article has been through review, deleting
 * it would destroy editorial history that docs/PRD.md §18 requires preserved.
 */
export const AUTHOR_DELETABLE_STATUSES: readonly ArticleStatus[] = ['DRAFT'];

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
