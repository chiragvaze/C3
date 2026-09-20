import { Types } from 'mongoose';
import { CategoryModel, type CategoryDocument } from './category.model.js';
import { ApiError } from '../../utils/ApiError.js';

/** Active categories, in their configured display order. */
export function listCategories(): Promise<CategoryDocument[]> {
  return CategoryModel.find({ isActive: true }).sort({ displayOrder: 1, name: 1 }).exec();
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
