import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import type { UserDocument } from '../users/user.model.js';
import { toCategoryDto } from '../articles/article.dto.js';
import type { CategoryDto } from '../articles/article.types.js';
import * as categoryService from './category.service.js';
import * as categoryFollowRepository from './categoryFollow.repository.js';

/**
 * Category following (docs/API.md §10, docs/DATABASE.md §10, Phase 9
 * decision BD-1).
 */

async function resolveCategoryOrThrow(categoryId: string): Promise<Types.ObjectId> {
  if (!Types.ObjectId.isValid(categoryId)) {
    throw new ApiError(404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Category not found.');
  }

  const objectId = new Types.ObjectId(categoryId);
  const category = await categoryService.findCategoryById(objectId);

  if (!category) {
    throw new ApiError(404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Category not found.');
  }

  return objectId;
}

export async function followCategory(
  user: UserDocument,
  categoryId: string,
): Promise<{ following: boolean }> {
  const objectId = await resolveCategoryOrThrow(categoryId);
  await categoryFollowRepository.follow(user._id, objectId);
  return { following: true };
}

export async function unfollowCategory(
  user: UserDocument,
  categoryId: string,
): Promise<{ following: boolean }> {
  const objectId = await resolveCategoryOrThrow(categoryId);
  await categoryFollowRepository.unfollow(user._id, objectId);
  return { following: false };
}

/** The caller's followed categories (docs/API.md §10). */
export async function listFollowedCategories(user: UserDocument): Promise<CategoryDto[]> {
  const categoryIds = await categoryFollowRepository.listFollowedCategoryIds(user._id);
  const categories = await categoryService.findCategoriesByIds(categoryIds);

  const byId = new Map(categories.map((category) => [category.id as string, category]));

  // Reapply the follow order: `findCategoriesByIds` does not guarantee it.
  return categoryIds
    .map((id) => byId.get(id.toString()))
    .filter((category): category is NonNullable<typeof category> => category !== undefined)
    .map(toCategoryDto);
}
