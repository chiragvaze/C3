import { MongoServerError } from 'mongodb';
import { Types } from 'mongoose';
import { TagModel, type TagDocument } from './tag.model.js';
import { ApiError } from '../../utils/ApiError.js';

const MONGO_DUPLICATE_KEY = 11000;

/**
 * Tag normalisation (docs/PRD.md §13).
 *
 * "AI", "ai" and " Ai " all reduce to the same `normalizedName`, so the same
 * concept is not stored repeatedly. The author's original casing is kept as
 * the display `name`.
 */
export function normalizeTagName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function tagSlug(name: string): string {
  return normalizeTagName(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function listTags(): Promise<TagDocument[]> {
  return TagModel.find({}).sort({ usageCount: -1, normalizedName: 1 }).limit(200).exec();
}

export function findTagsByIds(ids: Types.ObjectId[]): Promise<TagDocument[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return TagModel.find({ _id: { $in: ids } }).exec();
}

/** Resolve a tag slug to its document (docs/API.md §15). */
export function findTagBySlug(slug: string): Promise<TagDocument | null> {
  return TagModel.findOne({ slug: slug.trim().toLowerCase() }).exec();
}

/**
 * Create a tag, or return the existing one with the same normalised name.
 *
 * The unique index on `normalizedName` is the real guarantee: a concurrent
 * create surfaces as a duplicate-key error and is resolved by re-reading,
 * rather than by a check-then-insert race.
 */
export async function findOrCreateTag(
  name: string,
  createdBy: Types.ObjectId,
): Promise<TagDocument> {
  const normalizedName = normalizeTagName(name);
  const slug = tagSlug(name);

  if (slug.length === 0) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      name: 'Enter a usable tag name.',
    });
  }

  const existing = await TagModel.findOne({ normalizedName }).exec();
  if (existing) return existing;

  try {
    return await TagModel.create({
      name: name.trim(),
      normalizedName,
      slug,
      usageCount: 0,
      createdBy,
    });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
      const raced = await TagModel.findOne({ normalizedName }).exec();
      if (raced) return raced;
    }
    throw error;
  }
}

/** Verify every supplied tag id exists, returning the documents. */
export async function resolveTagIds(ids: string[]): Promise<Types.ObjectId[]> {
  if (ids.length === 0) return [];

  const objectIds = ids.map((id) => new Types.ObjectId(id));
  const found = await TagModel.find({ _id: { $in: objectIds } })
    .select('_id')
    .exec();

  if (found.length !== objectIds.length) {
    throw ApiError.validation('Please correct the highlighted fields.', {
      tagIds: 'One or more tags no longer exist.',
    });
  }

  return found.map((tag) => tag._id);
}
