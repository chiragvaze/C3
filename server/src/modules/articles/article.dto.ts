import type { ArticleDocument } from './article.model.js';
import type { ArticleVersionDocument } from './articleVersion.model.js';
import type { CategoryDocument } from '../categories/category.model.js';
import type { TagDocument } from '../tags/tag.model.js';
import type {
  ArticleDetailDto,
  ArticleStatus,
  ArticleSummaryDto,
  ArticleVersionDto,
  CategoryDto,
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
