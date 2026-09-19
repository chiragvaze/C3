import type { ArticleDocument } from './article.model.js';
import type { ArticleVersionDocument } from './articleVersion.model.js';
import type { CategoryDocument } from '../categories/category.model.js';
import type { TagDocument } from '../tags/tag.model.js';
import type { UserDocument } from '../users/user.model.js';
import { extractPlainText, type TipTapNode } from './tiptapContent.js';
import type {
  ArticleEngagementDto,
  ViewerInteractionDto,
} from '../interactions/interaction.types.js';
import type {
  AdminArticleDto,
  ArticleAuthorDto,
  ArticleDetailDto,
  ArticleEditorialDto,
  ArticleStatus,
  ArticleSummaryDto,
  ArticleVersionDto,
  CategoryDto,
  FeaturedDto,
  FeaturedNominationStatus,
  PublicArticleDetailDto,
  PublicArticleSummaryDto,
  PublicationDto,
  TagDto,
} from './article.types.js';

/**
 * Explicit document → DTO mapping (docs/CODING-RULES.md §8).
 *
 * Built field by field, so later-phase fields present on the document
 * (`review`, `publication`, `engagement`, `viewStats`, `removal`) cannot leak
 * through the API before the phase that owns them decides what is public.
 */

export function toCategoryDto(category: CategoryDocument): CategoryDto {
  return {
    id: category.id as string,
    name: category.name,
    slug: category.slug,
    description: category.description ?? null,
    displayOrder: category.displayOrder,
  };
}

export function toTagDto(tag: TagDocument): TagDto {
  return {
    id: tag.id as string,
    name: tag.name,
    slug: tag.slug,
    usageCount: tag.usageCount,
  };
}

export function toArticleSummary(
  article: ArticleDocument,
  category: CategoryDocument | null,
  tags: TagDocument[],
): ArticleSummaryDto {
  return {
    id: article.id as string,
    title: article.title,
    slug: article.slug,
    status: article.status as ArticleStatus,
    category: category ? toCategoryDto(category) : null,
    tags: tags.map(toTagDto),
    publication: toPublicationDto(article),
    featured: toFeaturedDto(article),
    createdAt: (article.createdAt as Date).toISOString(),
    updatedAt: (article.updatedAt as Date).toISOString(),
  };
}

export function toArticleDetail(
  article: ArticleDocument,
  version: ArticleVersionDocument | null,
  category: CategoryDocument | null,
  tags: TagDocument[],
): ArticleDetailDto {
  return {
    ...toArticleSummary(article, category, tags),
    authorId: article.authorId.toString(),
    currentVersionId: article.currentVersionId ? article.currentVersionId.toString() : null,
    versionNumber: version?.versionNumber ?? 0,
    content: version?.content ?? null,
  };
}

/** The author/administrator half of a by-slug read. */
export function toArticleEditorial(
  article: ArticleDocument,
  version: ArticleVersionDocument | null,
): ArticleEditorialDto {
  return {
    status: article.status as ArticleStatus,
    currentVersionId: article.currentVersionId ? article.currentVersionId.toString() : null,
    versionNumber: version?.versionNumber ?? 0,
    publication: toPublicationDto(article),
    featured: toFeaturedDto(article),
  };
}

// ---------------------------------------------------------------------------
// Phase 7 — publishing
// ---------------------------------------------------------------------------

function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function toPublicationDto(article: ArticleDocument): PublicationDto {
  return {
    scheduledAt: isoOrNull(article.publication?.scheduledAt),
    publishedAt: isoOrNull(article.publication?.publishedAt),
    unpublishedAt: isoOrNull(article.publication?.unpublishedAt),
    // `publication.scheduledBy` is deliberately absent: it exists to attribute
    // an audit record, and who scheduled an article is not information any
    // client needs.
  };
}

export function toFeaturedDto(article: ArticleDocument): FeaturedDto {
  return {
    isFeatured: article.featured?.isFeatured ?? false,
    featuredAt: isoOrNull(article.featured?.featuredAt),
    nominationStatus: (article.featured?.nominationStatus ?? 'NONE') as FeaturedNominationStatus,
    nominatedAt: isoOrNull(article.featured?.nominatedAt),
  };
}

/**
 * Author identity beside an article.
 *
 * Email, college id, role and approval state are all omitted
 * (docs/SECURITY.md §19, docs/PRD.md §29). An archived author keeps their name
 * and username so published work stays attributable (docs/DATABASE.md §17).
 */
export function toArticleAuthor(author: UserDocument | null): ArticleAuthorDto | null {
  if (!author) return null;

  return {
    id: author.id as string,
    fullName: author.profile.fullName,
    username: author.profile.username,
    profilePhoto: author.profile.profilePhoto ?? null,
    isFormerMember: author.accountStatus === 'ARCHIVED',
  };
}

const EXCERPT_LENGTH = 220;

/** A short plain-text lead-in for a card (docs/UI-UX.md §5). */
export function buildExcerpt(content: unknown): string {
  if (!content) return '';

  const text = extractPlainText(content as TipTapNode)
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length <= EXCERPT_LENGTH) return text;
  return `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…`;
}

/**
 * The first image in the body, used as a card preview (docs/UI-UX.md §5).
 *
 * Safe by construction: `validateArticleContent` already rejected any image
 * whose `src` is not an absolute http(s) URL, so nothing else can reach here.
 */
export function findPreviewImage(content: unknown): string | null {
  if (!content || typeof content !== 'object') return null;

  const node = content as TipTapNode;

  if (node.type === 'image') {
    const src = node.attrs?.['src'];
    return typeof src === 'string' ? src : null;
  }

  for (const child of node.content ?? []) {
    const found = findPreviewImage(child);
    if (found) return found;
  }

  return null;
}

/**
 * A published article for anyone, including anonymous readers.
 *
 * Built field by field from a fixed list. `viewStats` (docs/PRD.md §4, §28),
 * `review`, `removal`, `engagement`, `authorId` and the author's email have no
 * path into this shape.
 */
export function toPublicArticleSummary(
  article: ArticleDocument,
  version: ArticleVersionDocument | null,
  category: CategoryDocument | null,
  tags: TagDocument[],
  author: UserDocument | null,
  viewer: ViewerInteractionDto | null,
): PublicArticleSummaryDto {
  return {
    id: article.id as string,
    title: article.title,
    slug: article.slug,
    category: category ? toCategoryDto(category) : null,
    tags: tags.map(toTagDto),
    author: toArticleAuthor(author),
    publishedAt: isoOrNull(article.publication?.publishedAt),
    excerpt: buildExcerpt(version?.content),
    previewImageUrl: findPreviewImage(version?.content),
    isFeatured: article.featured?.isFeatured ?? false,
    engagement: toArticleEngagement(article),
    viewer,
  };
}

/**
 * Public engagement counts (docs/UI-UX.md §5).
 *
 * Three counters, named one at a time. `shareCount` is on the document but is
 * never emitted: nothing increments it in this phase, so publishing it would
 * be a number the server cannot stand behind. `viewStats` has no path here at
 * all — public view counts are forbidden (docs/PRD.md §10, §28).
 */
export function toArticleEngagement(article: ArticleDocument): ArticleEngagementDto {
  return {
    likeCount: article.engagement?.likeCount ?? 0,
    commentCount: article.engagement?.commentCount ?? 0,
    repostCount: article.engagement?.repostCount ?? 0,
  };
}

export function toPublicArticleDetail(
  article: ArticleDocument,
  version: ArticleVersionDocument | null,
  category: CategoryDocument | null,
  tags: TagDocument[],
  author: UserDocument | null,
  viewer: ViewerInteractionDto | null,
): PublicArticleDetailDto {
  return {
    ...toPublicArticleSummary(article, version, category, tags, author, viewer),
    content: version?.content ?? null,
  };
}

/** A row in the administrator's publishing queue. Carries no article body. */
export function toAdminArticle(
  article: ArticleDocument,
  category: CategoryDocument | null,
  author: UserDocument | null,
): AdminArticleDto {
  return {
    id: article.id as string,
    title: article.title,
    slug: article.slug,
    status: article.status as ArticleStatus,
    category: category ? toCategoryDto(category) : null,
    author: toArticleAuthor(author),
    publication: toPublicationDto(article),
    featured: toFeaturedDto(article),
    updatedAt: (article.updatedAt as Date).toISOString(),
  };
}

export function toVersionDto(version: ArticleVersionDocument): ArticleVersionDto {
  return {
    id: version.id as string,
    versionNumber: version.versionNumber,
    title: version.title,
    content: version.content,
    categoryId: version.categoryId ? version.categoryId.toString() : null,
    tagIds: version.tagIds.map((id) => id.toString()),
    createdAt: (version.createdAt as Date).toISOString(),
  };
}
