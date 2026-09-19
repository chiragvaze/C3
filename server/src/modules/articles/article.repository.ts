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

/**
 * Move an article to a new status, atomically.
 *
 * Both the owner and the set of acceptable current statuses are part of the
 * filter, so this is a compare-and-swap: a second concurrent submit, or a
 * submit racing a withdrawal, matches nothing rather than overwriting a state
 * that has already moved on. Returns `null` when the move did not apply.
 */
export function transitionStatus(params: {
  articleId: Types.ObjectId;
  authorId: Types.ObjectId;
  fromStatuses: readonly ArticleStatus[];
  toStatus: ArticleStatus;
  clearReviewLock?: boolean;
}): Promise<ArticleDocument | null> {
  const update: Record<string, unknown> = { status: params.toStatus };

  if (params.clearReviewLock === true) {
    // Withdrawing releases any reviewer assignment; the reviewer workflow that
    // sets these fields arrives in a later phase.
    update['review.reviewerId'] = null;
    update['review.claimedAt'] = null;
    update['review.lockExpiresAt'] = null;
  }

  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      authorId: params.authorId,
      status: { $in: [...params.fromStatuses] },
    },
    { $set: update },
    { new: true, runValidators: true },
  ).exec();
}

/** Statuses whose articles may sit in the reviewer queue. */
export const CLAIMABLE_STATUSES: readonly ArticleStatus[] = [
  'SUBMITTED',
  'RESUBMITTED',
  // An UNDER_REVIEW article whose lock was released or has expired returns to
  // the pool without changing status (no undocumented transition is invented).
  'UNDER_REVIEW',
];

/** Matches an article whose review lock is absent or has expired. */
function unlockedCondition(now: Date): Record<string, unknown> {
  return {
    $or: [
      { 'review.reviewerId': null },
      { 'review.lockExpiresAt': null },
      { 'review.lockExpiresAt': { $lt: now } },
    ],
  };
}

/**
 * Atomically claim an article for review (docs/ARCHITECTURE.md §9,
 * docs/CODING-RULES.md §10, docs/SECURITY.md §8).
 *
 * A single conditional update does everything: it requires a claimable
 * status, requires the lock to be absent or expired, and excludes the
 * article's own author. Two reviewers racing therefore cannot both match —
 * the loser updates nothing. There is no read-then-write anywhere in this
 * path.
 */
export function claimArticle(params: {
  articleId: Types.ObjectId;
  reviewerId: Types.ObjectId;
  now: Date;
  lockExpiresAt: Date;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: { $in: [...CLAIMABLE_STATUSES] },
      // An author may never review their own article
      // (docs/USER-FLOWS.md §25 invariant 3).
      authorId: { $ne: params.reviewerId },
      ...unlockedCondition(params.now),
    },
    {
      $set: {
        status: 'UNDER_REVIEW' satisfies ArticleStatus,
        'review.reviewerId': params.reviewerId,
        'review.claimedAt': params.now,
        'review.lockExpiresAt': params.lockExpiresAt,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Release a review lock, leaving the article's status untouched.
 *
 * When `reviewerId` is supplied the release is scoped to that reviewer, so a
 * reviewer can only drop their own lock. Omitting it is the administrative
 * override.
 */
export function releaseClaim(params: {
  articleId: Types.ObjectId;
  reviewerId?: Types.ObjectId;
}): Promise<ArticleDocument | null> {
  const filter: Record<string, unknown> = { _id: params.articleId };
  if (params.reviewerId) filter['review.reviewerId'] = params.reviewerId;

  return ArticleModel.findOneAndUpdate(
    filter,
    {
      $set: {
        'review.reviewerId': null,
        'review.claimedAt': null,
        'review.lockExpiresAt': null,
      },
    },
    { new: true },
  ).exec();
}

/**
 * Statuses an administrator may reassign.
 *
 * The same set as `CLAIMABLE_STATUSES`: reassignment hands an article to a
 * reviewer, so it is only meaningful where a reviewer could have claimed it.
 * `CHANGES_REQUESTED` is pointedly absent — that article is back with its
 * author, and forcing it to `UNDER_REVIEW` would strand a revision in
 * progress. `DRAFT`, `REJECTED`, `APPROVED` and the publishing states are
 * outside the review workflow entirely.
 */
export const REASSIGNABLE_STATUSES: readonly ArticleStatus[] = CLAIMABLE_STATUSES;

/**
 * Administrative reassignment of a review to another reviewer.
 *
 * The status precondition lives inside the filter, so an article that leaves a
 * reassignable state between the service's check and this write matches
 * nothing rather than being dragged back into review.
 */
export function reassignClaim(params: {
  articleId: Types.ObjectId;
  reviewerId: Types.ObjectId;
  now: Date;
  lockExpiresAt: Date;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: { $in: [...REASSIGNABLE_STATUSES] },
      authorId: { $ne: params.reviewerId },
    },
    {
      $set: {
        status: 'UNDER_REVIEW' satisfies ArticleStatus,
        'review.reviewerId': params.reviewerId,
        'review.claimedAt': params.now,
        'review.lockExpiresAt': params.lockExpiresAt,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Apply a review decision, atomically.
 *
 * The filter re-asserts the whole precondition — still UNDER_REVIEW, still
 * locked by this reviewer, lock still unexpired — so a decision submitted
 * after the lock lapsed or after an admin reassigned the article matches
 * nothing instead of overwriting someone else's work.
 */
export function applyReviewDecision(params: {
  articleId: Types.ObjectId;
  reviewerId: Types.ObjectId;
  now: Date;
  nextStatus: ArticleStatus;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: 'UNDER_REVIEW' satisfies ArticleStatus,
      'review.reviewerId': params.reviewerId,
      'review.lockExpiresAt': { $gt: params.now },
    },
    {
      $set: {
        status: params.nextStatus,
        'review.reviewerId': null,
        'review.claimedAt': null,
        'review.lockExpiresAt': null,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

export async function setLastReviewId(
  articleId: Types.ObjectId,
  reviewId: Types.ObjectId,
): Promise<void> {
  await ArticleModel.updateOne(
    { _id: articleId },
    { $set: { 'review.lastReviewId': reviewId } },
  ).exec();
}

/** Articles a reviewer may claim right now, excluding their own work. */
export function findClaimableArticles(
  reviewerId: Types.ObjectId,
  now: Date,
): Promise<ArticleDocument[]> {
  return ArticleModel.find({
    status: { $in: [...CLAIMABLE_STATUSES] },
    authorId: { $ne: reviewerId },
    ...unlockedCondition(now),
  })
    .sort({ updatedAt: 1 })
    .limit(100)
    .exec();
}

/** Articles this reviewer currently holds an unexpired lock on. */
export function findArticlesLockedBy(
  reviewerId: Types.ObjectId,
  now: Date,
): Promise<ArticleDocument[]> {
  return ArticleModel.find({
    'review.reviewerId': reviewerId,
    'review.lockExpiresAt': { $gt: now },
  })
    .sort({ 'review.lockExpiresAt': 1 })
    .exec();
}

/** Highest version number currently recorded for an article. */
export async function latestVersionNumber(articleId: Types.ObjectId): Promise<number> {
  const latest = await ArticleVersionModel.findOne({ articleId })
    .sort({ versionNumber: -1 })
    .select('versionNumber')
    .exec();

  return latest?.versionNumber ?? 0;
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
