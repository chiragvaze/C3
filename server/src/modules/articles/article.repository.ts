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

/**
 * Load a batch of versions by id, for building a page of public summaries.
 *
 * Used instead of one `findVersionById` per article (docs/PRD.md §43,
 * Phase 9 decision BD-9).
 */
export function findVersionsByIds(versionIds: Types.ObjectId[]): Promise<ArticleVersionDocument[]> {
  if (versionIds.length === 0) return Promise.resolve([]);
  return ArticleVersionModel.find({ _id: { $in: versionIds } }).exec();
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

/**
 * The content of every stored article version, one at a time — the media
 * cleanup task's source of truth for which images are in use. Content lives
 * only in versions, so this covers drafts, revisions under review and
 * published history alike.
 */
export function streamVersionContents(): AsyncIterable<{ content: unknown }> {
  return ArticleVersionModel.find({}, { content: 1, _id: 0 }).lean().cursor();
}

/** The fields that decide who may see an article's images (media access). */
export interface ArticleMediaAccess {
  _id: Types.ObjectId;
  status: ArticleStatus;
  authorId: Types.ObjectId;
  currentVersionId?: Types.ObjectId | null;
  review?: { reviewerId?: Types.ObjectId | null } | null;
}

export function findArticlesForMediaAccess(
  articleIds: Types.ObjectId[],
): Promise<ArticleMediaAccess[]> {
  if (articleIds.length === 0) return Promise.resolve([]);
  return ArticleModel.find(
    { _id: { $in: articleIds } },
    { status: 1, authorId: 1, currentVersionId: 1, 'review.reviewerId': 1 },
  )
    .lean<ArticleMediaAccess[]>()
    .exec();
}

/** The content of these versions (and which article each belongs to). */
export function findVersionContents(
  versionIds: Types.ObjectId[],
): Promise<{ _id: Types.ObjectId; articleId: Types.ObjectId; content: unknown }[]> {
  if (versionIds.length === 0) return Promise.resolve([]);
  return ArticleVersionModel.find({ _id: { $in: versionIds } }, { articleId: 1, content: 1 })
    .lean<{ _id: Types.ObjectId; articleId: Types.ObjectId; content: unknown }[]>()
    .exec();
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

// ---------------------------------------------------------------------------
// Phase 7 — publishing
//
// Administrative and scheduler transitions. These are deliberately separate
// from `transitionStatus` above, which scopes every write to `authorId`: that
// ownership filter is an author-action security control and is never relaxed.
// Each function below is a single conditional update carrying its whole
// precondition, so two concurrent operations cannot both apply — the loser
// matches nothing and receives `null` (docs/PRD.md §42).
// ---------------------------------------------------------------------------

/**
 * Publish an article (docs/USER-FLOWS.md §12).
 *
 * The acceptable source statuses live inside the filter, so an article that
 * leaves a publishable state between the service's check and this write
 * matches nothing rather than being published from an unapproved state.
 */
export function publishArticle(params: {
  articleId: Types.ObjectId;
  fromStatuses: readonly ArticleStatus[];
  now: Date;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: { $in: [...params.fromStatuses] },
    },
    {
      $set: {
        status: 'PUBLISHED' satisfies ArticleStatus,
        // The actual instant publication happened, not the instant it was
        // scheduled for. `publication.scheduledAt` is left in place as the
        // record of what was intended.
        'publication.publishedAt': params.now,
        'publication.unpublishedAt': null,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Publish a scheduled article whose time has arrived — the scheduler's write.
 *
 * `publication.scheduledAt` is re-asserted inside the filter, not merely in the
 * query that found the article. That closes the window in which an
 * administrator reschedules or cancels between the scheduler's read and its
 * write, and it is also what makes running several server instances safe:
 * whichever tick gets there first is the only one that matches.
 *
 * `scheduledBy` is the account whose authority the scheduler checked just
 * before this write; matching it binds that check to this exact schedule, so a
 * schedule taken over by someone else in between is never published on the
 * strength of the previous owner's check.
 */
export function publishDueScheduled(params: {
  articleId: Types.ObjectId;
  scheduledBy: Types.ObjectId | null;
  now: Date;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: 'SCHEDULED' satisfies ArticleStatus,
      'publication.scheduledAt': { $ne: null, $lte: params.now },
      'publication.scheduledBy': params.scheduledBy,
    },
    {
      $set: {
        status: 'PUBLISHED' satisfies ArticleStatus,
        'publication.publishedAt': params.now,
        'publication.unpublishedAt': null,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Schedule, or reschedule, a publication (docs/PRD.md §22).
 *
 * `scheduledBy` records the administrator whose decision this is, so the
 * scheduler can later attribute the publication to a real person instead of a
 * synthetic system account (docs/DATABASE.md §3).
 */
export function scheduleArticle(params: {
  articleId: Types.ObjectId;
  fromStatuses: readonly ArticleStatus[];
  scheduledAt: Date;
  scheduledBy: Types.ObjectId;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: { $in: [...params.fromStatuses] },
    },
    {
      $set: {
        status: 'SCHEDULED' satisfies ArticleStatus,
        'publication.scheduledAt': params.scheduledAt,
        'publication.scheduledBy': params.scheduledBy,
        'publication.unpublishedAt': null,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Cancel a scheduled publication (docs/PRD.md §22).
 *
 * Returns the article to `APPROVED` and clears the schedule. Requiring
 * `SCHEDULED` in the filter means a cancellation racing the scheduler cannot
 * un-publish an article that has just gone live — it simply matches nothing.
 *
 * `scheduledBy`, when given, cancels only a schedule that account still owns:
 * one an administrator has since taken over (rescheduled) is left alone.
 */
export function cancelSchedule(params: {
  articleId: Types.ObjectId;
  scheduledBy?: Types.ObjectId;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: 'SCHEDULED' satisfies ArticleStatus,
      ...(params.scheduledBy ? { 'publication.scheduledBy': params.scheduledBy } : {}),
    },
    {
      $set: {
        status: 'APPROVED' satisfies ArticleStatus,
        'publication.scheduledAt': null,
        'publication.scheduledBy': null,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Unpublish an article (docs/PRD.md §6.4).
 *
 * `publication.publishedAt` and `slug` survive: the original publication date
 * is part of the archive record, and a shared link must not change meaning
 * (docs/PRD.md §23.3). Featured state is preserved too — unpublishing already
 * removes the article from every public surface, so clearing an editorial
 * decision as a side effect would destroy information for no benefit.
 */
export function unpublishArticle(params: {
  articleId: Types.ObjectId;
  now: Date;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: 'PUBLISHED' satisfies ArticleStatus,
    },
    {
      $set: {
        status: 'UNPUBLISHED' satisfies ArticleStatus,
        'publication.unpublishedAt': params.now,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Record a reviewer's featured nomination (docs/PRD.md §21).
 *
 * Pointedly does not touch `featured.isFeatured`: a nomination is a request for
 * an administrator's decision, not the decision itself. The article's author is
 * excluded in the filter as well as in the service, so nobody can nominate
 * their own work.
 */
export function nominateFeatured(params: {
  articleId: Types.ObjectId;
  reviewerId: Types.ObjectId;
  statuses: readonly ArticleStatus[];
  now: Date;
}): Promise<ArticleDocument | null> {
  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: { $in: [...params.statuses] },
      authorId: { $ne: params.reviewerId },
    },
    {
      $set: {
        'featured.nominationStatus': 'PENDING',
        'featured.nominatedBy': params.reviewerId,
        'featured.nominatedAt': params.now,
      },
    },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * An administrator's featured decision (docs/PRD.md §21).
 *
 * Featuring resolves any pending nomination to `APPROVED`; unfeaturing resets
 * the nomination so the article can be nominated again later. Featuring
 * directly, with no nomination, is explicitly permitted by the documentation.
 */
export function setFeatured(params: {
  articleId: Types.ObjectId;
  adminId: Types.ObjectId;
  featured: boolean;
  statuses: readonly ArticleStatus[];
  now: Date;
}): Promise<ArticleDocument | null> {
  const update = params.featured
    ? {
        'featured.isFeatured': true,
        'featured.featuredAt': params.now,
        'featured.featuredBy': params.adminId,
        'featured.nominationStatus': 'APPROVED',
      }
    : {
        'featured.isFeatured': false,
        'featured.featuredAt': null,
        'featured.featuredBy': null,
        'featured.nominationStatus': 'NONE',
        'featured.nominatedBy': null,
        'featured.nominatedAt': null,
      };

  return ArticleModel.findOneAndUpdate(
    {
      _id: params.articleId,
      status: { $in: [...params.statuses] },
    },
    { $set: update },
    { new: true, runValidators: true },
  ).exec();
}

/**
 * Scheduled articles whose publication time has arrived.
 *
 * Rides the documented `status + publication.scheduledAt` index. Bounded so a
 * long backlog after downtime is drained over several ticks rather than in one
 * enormous batch.
 */
/**
 * Pending scheduled publications one account created — the set whose
 * schedules end when that account loses publishing authority
 * (docs/SECURITY.md §6.3). Only `SCHEDULED` articles, so the status index
 * keeps this small.
 */
export function findScheduledBy(userId: Types.ObjectId): Promise<ArticleDocument[]> {
  return ArticleModel.find({
    status: 'SCHEDULED' satisfies ArticleStatus,
    'publication.scheduledBy': userId,
  }).exec();
}

export function findDueScheduled(now: Date, limit: number): Promise<ArticleDocument[]> {
  return ArticleModel.find({
    status: 'SCHEDULED' satisfies ArticleStatus,
    'publication.scheduledAt': { $ne: null, $lte: now },
  })
    .sort({ 'publication.scheduledAt': 1 })
    .limit(limit)
    .exec();
}

export interface PaginationOptions {
  page: number;
  limit: number;
}

/**
 * The public listing: published articles, newest first (docs/API.md §3).
 *
 * The status filter is a literal, not a parameter, so no caller can widen this
 * query to include unpublished work.
 */
export async function listPublished(
  options: PaginationOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter = { status: 'PUBLISHED' satisfies ArticleStatus };

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort({ 'publication.publishedAt': -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}

/** Published articles by one author, for their public profile (docs/PRD.md §29). */
export async function listPublishedByAuthor(
  authorId: Types.ObjectId,
  options: PaginationOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter = { authorId, status: 'PUBLISHED' satisfies ArticleStatus };

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort({ 'publication.publishedAt': -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}

/**
 * The administrator's publishing queue.
 *
 * Deliberately minimal: an optional status filter and pagination. The wider
 * article-management surface belongs to the admin phase.
 */
export async function listForAdmin(
  options: PaginationOptions & { status?: ArticleStatus },
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter: Record<string, unknown> = {};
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

/** Articles awaiting an administrator's featured decision (docs/UI-UX.md §9). */
export async function listPendingNominations(
  options: PaginationOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter = { 'featured.nominationStatus': 'PENDING' };

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort({ 'featured.nominatedAt': -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}

// ---------------------------------------------------------------------------
// Phase 8 — engagement
// ---------------------------------------------------------------------------

/** The engagement counters an interaction may move (docs/DATABASE.md §3). */
export type EngagementCounter = 'likeCount' | 'commentCount' | 'repostCount';

/**
 * Move one engagement counter, atomically (docs/CODING-RULES.md §15).
 *
 * Callers must only reach this when the underlying interaction record actually
 * changed, so a duplicate request cannot count twice. `shareCount` is
 * deliberately not reachable: nothing in this phase increments it.
 */
export async function incrementEngagement(
  articleId: Types.ObjectId,
  counter: EngagementCounter,
  delta: number,
): Promise<number> {
  const updated = await ArticleModel.findOneAndUpdate(
    { _id: articleId },
    { $inc: { [`engagement.${counter}`]: delta } },
    { new: true },
  ).exec();

  return updated?.engagement?.[counter] ?? 0;
}

/**
 * Published articles from a set of ids, preserving the order given.
 *
 * Used by Saved Articles and profile reposts: the interaction collections hold
 * ids in interaction order, and the article documents come back in whatever
 * order MongoDB likes, so the caller's ordering is reapplied here.
 *
 * The `PUBLISHED` filter is what stops a private list from leaking an article
 * that has since been unpublished (Phase 8 decision A6).
 */
export async function findPublishedByIds(articleIds: Types.ObjectId[]): Promise<ArticleDocument[]> {
  if (articleIds.length === 0) return [];

  const articles = await ArticleModel.find({
    _id: { $in: articleIds },
    status: 'PUBLISHED' satisfies ArticleStatus,
  }).exec();

  const byId = new Map(articles.map((article) => [article.id as string, article]));

  return articleIds
    .map((id) => byId.get(id.toString()))
    .filter((article): article is ArticleDocument => article !== undefined);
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

/**
 * A batch of articles by id, any status (docs/PRD.md §43, Phase 11).
 *
 * Unlike `findPublishedByIds`, this is for admin-facing moderation surfaces —
 * the reports queue and the removal-requests queue — which must show an
 * article regardless of its current status.
 */
export async function findArticlesByIds(articleIds: Types.ObjectId[]): Promise<ArticleDocument[]> {
  if (articleIds.length === 0) return [];
  return ArticleModel.find({ _id: { $in: articleIds } }).exec();
}

/**
 * Flag/clear an article's pending removal request (docs/DATABASE.md §3, §12).
 *
 * Plain sets, not conditional updates: the unique partial index on
 * `removal_requests` is what actually prevents two pending requests for the
 * same article, so nothing here needs to race-guard the flag itself.
 */
export function setRemovalRequested(
  articleId: Types.ObjectId,
  removalRequestId: Types.ObjectId,
): Promise<unknown> {
  return ArticleModel.updateOne(
    { _id: articleId },
    { $set: { 'removal.removalRequested': true, 'removal.removalRequestId': removalRequestId } },
  ).exec();
}

export function clearRemovalRequested(articleId: Types.ObjectId): Promise<unknown> {
  return ArticleModel.updateOne(
    { _id: articleId },
    { $set: { 'removal.removalRequested': false } },
  ).exec();
}
