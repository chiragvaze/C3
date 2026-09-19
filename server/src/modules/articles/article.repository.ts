import { Types } from 'mongoose';
import { ArticleModel, type ArticleDocument } from './article.model.js';
import { ArticleVersionModel, type ArticleVersionDocument } from './articleVersion.model.js';
import type { ArticleStatus } from './article.types.js';

/**
 * Persistence for articles and their versions.
 *
 * Every filter is built explicitly from primitives; no caller-supplied object
 * is spread into a query (docs/SECURITY.md §16).
 */

export function toObjectId(value: string): Types.ObjectId | null {
  return Types.ObjectId.isValid(value) ? new Types.ObjectId(value) : null;
}

export function findArticleById(articleId: string): Promise<ArticleDocument | null> {
  const id = toObjectId(articleId);
  if (!id) return Promise.resolve(null);
  return ArticleModel.findById(id).exec();
}

export function findArticleBySlug(slug: string): Promise<ArticleDocument | null> {
  return ArticleModel.findOne({ slug: slug.trim().toLowerCase() }).exec();
}

export function findVersionById(versionId: Types.ObjectId): Promise<ArticleVersionDocument | null> {
  return ArticleVersionModel.findById(versionId).exec();
}

export function findVersionsForArticle(
  articleId: Types.ObjectId,
): Promise<ArticleVersionDocument[]> {
  return ArticleVersionModel.find({ articleId }).sort({ versionNumber: -1 }).exec();
}

export function createArticle(data: {
  authorId: Types.ObjectId;
  title: string;
  slug: string;
  categoryId: Types.ObjectId | null;
  tagIds: Types.ObjectId[];
}): Promise<ArticleDocument> {
  return ArticleModel.create({
    authorId: data.authorId,
    title: data.title,
    slug: data.slug,
    categoryId: data.categoryId,
    tagIds: data.tagIds,
    status: 'DRAFT' satisfies ArticleStatus,
  });
}

export function createVersion(data: {
  articleId: Types.ObjectId;
  versionNumber: number;
  title: string;
  content: unknown;
  categoryId: Types.ObjectId | null;
  tagIds: Types.ObjectId[];
  createdBy: Types.ObjectId;
}): Promise<ArticleVersionDocument> {
  return ArticleVersionModel.create(data);
}

export async function setCurrentVersion(
  articleId: Types.ObjectId,
  versionId: Types.ObjectId,
): Promise<void> {
  await ArticleModel.updateOne(
    { _id: articleId },
    { $set: { currentVersionId: versionId } },
  ).exec();
}

export interface ArticleMetadataUpdate {
  title?: string;
  slug?: string;
  categoryId?: Types.ObjectId | null;
  tagIds?: Types.ObjectId[];
}

/**
 * Update an article's metadata, scoped to its owner.
 *
 * `authorId` is part of the filter rather than checked beforehand, so a
 * mismatched owner updates nothing instead of relying on an earlier read
 * (docs/SECURITY.md §7).
 */
export function updateArticleMetadata(
  articleId: Types.ObjectId,
  authorId: Types.ObjectId,
  update: ArticleMetadataUpdate,
): Promise<ArticleDocument | null> {
  const fields: Record<string, unknown> = {};
  if (update.title !== undefined) fields['title'] = update.title;
  if (update.slug !== undefined) fields['slug'] = update.slug;
  if (update.categoryId !== undefined) fields['categoryId'] = update.categoryId;
  if (update.tagIds !== undefined) fields['tagIds'] = update.tagIds;

  if (Object.keys(fields).length === 0) {
    return ArticleModel.findOne({ _id: articleId, authorId }).exec();
  }

  return ArticleModel.findOneAndUpdate(
    { _id: articleId, authorId },
    { $set: fields },
    { new: true, runValidators: true },
  ).exec();
}

export interface VersionContentUpdate {
  title?: string;
  content?: unknown;
  categoryId?: Types.ObjectId | null;
  tagIds?: Types.ObjectId[];
}

/** Update the working draft version in place. */
export async function updateVersion(
  versionId: Types.ObjectId,
  update: VersionContentUpdate,
): Promise<void> {
  const fields: Record<string, unknown> = {};
  if (update.title !== undefined) fields['title'] = update.title;
  if (update.content !== undefined) fields['content'] = update.content;
  if (update.categoryId !== undefined) fields['categoryId'] = update.categoryId;
  if (update.tagIds !== undefined) fields['tagIds'] = update.tagIds;

  if (Object.keys(fields).length === 0) return;

  await ArticleVersionModel.updateOne({ _id: versionId }, { $set: fields }).exec();
}

/** Delete an article and its versions, scoped to its owner and status. */
export async function deleteOwnedArticle(
  articleId: Types.ObjectId,
  authorId: Types.ObjectId,
  deletableStatuses: readonly ArticleStatus[],
): Promise<boolean> {
  const result = await ArticleModel.deleteOne({
    _id: articleId,
    authorId,
    status: { $in: [...deletableStatuses] },
  }).exec();

  if (result.deletedCount !== 1) return false;

  await ArticleVersionModel.deleteMany({ articleId }).exec();
  return true;
}

export interface ListArticlesOptions {
  authorId: Types.ObjectId;
  status?: ArticleStatus;
  page: number;
  limit: number;
}

export async function listArticlesByAuthor(
  options: ListArticlesOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter: Record<string, unknown> = { authorId: options.authorId };
  if (options.status) filter['status'] = options.status;

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort({ updatedAt: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}
