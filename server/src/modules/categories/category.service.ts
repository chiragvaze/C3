import { Types } from 'mongoose';
import { CategoryModel, type CategoryDocument } from './category.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { redisKey } from '../../config/redis.js';
import { cacheDelete, readThrough } from '../../utils/cache.js';
import { toCategoryDto } from '../articles/article.dto.js';
import type { CategoryDto } from '../articles/article.types.js';

/**
 * How long the public category list is cached (docs/SCALABILITY.md §Phase 2).
 * Categories only change through the seed, which invalidates explicitly; the
 * TTL bounds anything changed out of band, e.g. directly in the database.
 */
export const CATEGORY_CACHE_TTL_SECONDS = 300;

const categoryCacheKey = (): string => redisKey('cache', 'categories');

/** Active categories, in their configured display order. */
export function listCategories(): Promise<CategoryDocument[]> {
  return CategoryModel.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).exec();
}

/** `GET /api/categories`: public and identical for every caller, so cached. */
export function listPublicCategories(): Promise<CategoryDto[]> {
  return readThrough(categoryCacheKey(), CATEGORY_CACHE_TTL_SECONDS, async () =>
    (await listCategories()).map(toCategoryDto),
  );
}

/** Drop the cached category list after categories change. */
export function invalidateCategoryCache(): Promise<void> {
  return cacheDelete(categoryCacheKey());
}

export function findCategoryById(id: Types.ObjectId): Promise<CategoryDocument | null> {
  return CategoryModel.findById(id).exec();
}

/**
 * Load a batch of categories by id, for building a page of public summaries.
 *
 * Used instead of one `findCategoryById` per article (docs/PRD.md §43,
 * Phase 9 decision BD-9).
 */
export function findCategoriesByIds(ids: Types.ObjectId[]): Promise<CategoryDocument[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return CategoryModel.find({ _id: { $in: ids } }).exec();
}

/** Resolve a category slug to its document (docs/API.md §15). */
export function findCategoryBySlug(slug: string): Promise<CategoryDocument | null> {
  return CategoryModel.findOne({ slug: slug.trim().toLowerCase() }).exec();
}

/**
 * Resolve a caller-supplied category id.
 *
 * An unknown or inactive category is a validation failure rather than a
 * silent null, so an author cannot file an article under a category that does
 * not exist.
 */
export async function resolveCategoryId(id: string | null): Promise<Types.ObjectId | null> {
  if (id === null) return null;

  const objectId = new Types.ObjectId(id);
  const category = await CategoryModel.findOne({ _id: objectId, isActive: true }).exec();

  if (!category) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      categoryId: 'Choose a valid category.',
    });
  }

  return category._id;
}
