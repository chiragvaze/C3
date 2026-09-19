import type {
  ArticleEngagementDto,
  ViewerInteractionDto,
} from '../interactions/interaction.types.js';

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
 * State of the featured *nomination* step (docs/DATABASE.md §3).
 *
 * Featured is two decisions, not one: a reviewer nominates and an
 * administrator approves (docs/PRD.md §21). This tracks the first step only —
 * whether an article is actually featured is `featured.isFeatured`, which no
 * reviewer can set.
 *
 * `NONE`      — never nominated, or a previous nomination was withdrawn.
 * `PENDING`   — a reviewer has nominated it; awaiting an administrator.
 * `APPROVED`  — an administrator accepted it; the article is featured.
 * `DECLINED`  — an administrator rejected the nomination.
 */
export const FEATURED_NOMINATION_STATUSES = ['NONE', 'PENDING', 'APPROVED', 'DECLINED'] as const;

export type FeaturedNominationStatus = (typeof FEATURED_NOMINATION_STATUSES)[number];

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

/**
 * Summary shape for the author's own list views; omits the article body.
 *
 * `publication` and `featured` are read-only here: the dashboard shows an
 * author when their article is scheduled or published, but every action that
 * changes those values is an administrator's (docs/PRD.md §22).
 */
export interface ArticleSummaryDto {
  id: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  category: CategoryDto | null;
  tags: TagDto[];
  publication: PublicationDto;
  featured: FeaturedDto;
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

/**
 * The privileged half of `GET /api/articles/:slug`.
 *
 * Present only when the caller is the article's author or an administrator.
 * Its absence is what tells the client it is looking at a public read.
 */
export interface ArticleEditorialDto {
  status: ArticleStatus;
  currentVersionId: string | null;
  versionNumber: number;
  publication: PublicationDto;
  featured: FeaturedDto;
}

/** Publishing timestamps (docs/DATABASE.md §3). */
export interface PublicationDto {
  scheduledAt: string | null;
  publishedAt: string | null;
  unpublishedAt: string | null;
}

/**
 * Featured state.
 *
 * `nominatedBy` is an id only — resolving it to a name is done by the
 * endpoints that need it, and never on a public response.
 */
export interface FeaturedDto {
  isFeatured: boolean;
  featuredAt: string | null;
  nominationStatus: FeaturedNominationStatus;
  nominatedAt: string | null;
}

/** Author identity as shown beside a published article (docs/PRD.md §29). */
export interface ArticleAuthorDto {
  id: string;
  fullName: string;
  username: string;
  profilePhoto: string | null;
  /** Archived accounts keep their attribution and read "Former Member". */
  isFormerMember: boolean;
}

/**
 * A published article in a public list (docs/UI-UX.md §5).
 *
 * Carries no view counts (docs/PRD.md §4, §28), no review data, no removal
 * data and no author email. Engagement counters are omitted entirely rather
 * than reported as zero — they arrive with Phase 8.
 */
export interface PublicArticleSummaryDto {
  id: string;
  title: string;
  slug: string;
  category: CategoryDto | null;
  tags: TagDto[];
  author: ArticleAuthorDto | null;
  publishedAt: string | null;
  excerpt: string;
  previewImageUrl: string | null;
  isFeatured: boolean;
  /**
   * Public engagement counts (docs/UI-UX.md §5).
   *
   * Carries no `shareCount` — nothing increments it in this phase — and no
   * bookmark count, because bookmarks are private (docs/PRD.md §24).
   */
  engagement: ArticleEngagementDto;
  /**
   * The calling user's own interaction state, or `null` for an anonymous
   * reader. Its absence is what tells the client there is no personal state
   * to render.
   */
  viewer: ViewerInteractionDto | null;
}

/** A published article's full reading view (docs/UI-UX.md §6). */
export interface PublicArticleDetailDto extends PublicArticleSummaryDto {
  /** Validated TipTap JSON, rendered read-only by the client. */
  content: unknown;
}

/** A row in the administrator's publishing queue (docs/UI-UX.md §9). */
export interface AdminArticleDto {
  id: string;
  title: string;
  slug: string;
  status: ArticleStatus;
  category: CategoryDto | null;
  author: ArticleAuthorDto | null;
  publication: PublicationDto;
  featured: FeaturedDto;
  updatedAt: string;
}
