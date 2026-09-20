import { MongoServerError } from 'mongodb';
import type { Types } from 'mongoose';
import { CategoryFollowModel } from './categoryFollow.model.js';

/**
 * Persistence for category following (docs/DATABASE.md §10, Phase 9
 * decision BD-1).
 *
 * `docs/API.md` §10 documents explicit `POST`/`DELETE` verbs rather than a
 * single toggle, so following and unfollowing are separate, each idempotent
 * on its own: following twice, or unfollowing something never followed, both
 * settle on the same end state without error.
 */

const MONGO_DUPLICATE_KEY = 11000;

/**
 * Start following a category.
 *
 * Not a read-then-write: the unique `(userId, categoryId)` index is what
 * actually prevents a duplicate record, so a concurrent double-submit that
 * hits the index is treated as success rather than an error.
 */
export async function follow(userId: Types.ObjectId, categoryId: Types.ObjectId): Promise<void> {
  try {
    await CategoryFollowModel.create({ userId, categoryId });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
      return;
    }
    throw error;
  }
}

/** Stop following a category. Removing a non-existent follow is a no-op. */
export async function unfollow(userId: Types.ObjectId, categoryId: Types.ObjectId): Promise<void> {
  await CategoryFollowModel.deleteOne({ userId, categoryId }).exec();
}

/** Category ids a user follows, most recently followed first. */
export async function listFollowedCategoryIds(userId: Types.ObjectId): Promise<Types.ObjectId[]> {
  const records = await CategoryFollowModel.find({ userId })
    .sort({ createdAt: -1 })
    .select('categoryId')
    .lean()
    .exec();

  return (records as unknown as { categoryId: Types.ObjectId }[]).map(
    (record) => record.categoryId,
  );
}
