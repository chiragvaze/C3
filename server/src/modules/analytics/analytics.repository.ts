import { MongoServerError } from 'mongodb';
import type { PipelineStage, Types } from 'mongoose';
import { ArticleModel, type ArticleDocument } from '../articles/article.model.js';
import { PUBLIC_STATUS } from '../articles/articleState.js';
import { UserModel } from '../users/user.model.js';
import { ArticleViewEventModel } from './articleViewEvent.model.js';
import { VIEW_DEDUP_WINDOW_MS } from './analytics.constants.js';

/**
 * Analytics persistence (docs/DATABASE.md §3, §13).
 *
 * Two jobs: appending deduplicated view events, and summing counters that
 * already live on `articles`. No analytics read ever scans the event stream —
 * every figure an endpoint returns comes from `viewStats.totalViews` and the
 * Phase 8 `engagement.*` counters, so a page of analytics costs a fixed
 * handful of queries regardless of how many views were recorded.
 */

const MONGO_DUPLICATE_KEY = 11000;

export interface PaginationOptions {
  page: number;
  limit: number;
}

/** The 24-hour bucket `now` falls in, aligned so concurrent calls agree. */
export function bucketStartFor(now: Date): Date {
  return new Date(Math.floor(now.getTime() / VIEW_DEDUP_WINDOW_MS) * VIEW_DEDUP_WINDOW_MS);
}

/**
 * Append a view event unless this identity already viewed this article inside
 * the rolling window (Phase 10 decision BD-3).
 *
 * Two mechanisms, each doing a different job:
 *
 *  1. The rolling pre-check enforces the *24-hour* rule across bucket
 *     boundaries — a view at 23:59 must still suppress one at 00:01.
 *  2. The upsert, keyed on the unique `(articleId, identityKey, bucketStart)`
 *     index, enforces it under *concurrency*: two simultaneous requests
 *     compute the same bucket, so one inserts and the other matches the
 *     document that just landed. Neither is a read-then-write.
 *
 * Returns whether this call created the event — the caller moves the counter
 * only then, which is the same `changed` discipline the Phase 8 toggles use
 * (docs/CODING-RULES.md §15).
 */
export async function recordViewEvent(params: {
  articleId: Types.ObjectId;
  identityKey: string;
  viewerUserId: Types.ObjectId | null;
  anonymousVisitorKey: string | null;
  now: Date;
}): Promise<boolean> {
  const windowStart = new Date(params.now.getTime() - VIEW_DEDUP_WINDOW_MS);

  const recent = await ArticleViewEventModel.exists({
    articleId: params.articleId,
    identityKey: params.identityKey,
    timestamp: { $gt: windowStart },
  });

  if (recent) return false;

  const bucketStart = bucketStartFor(params.now);

  try {
    const result = await ArticleViewEventModel.findOneAndUpdate(
      { articleId: params.articleId, identityKey: params.identityKey, bucketStart },
      {
        $setOnInsert: {
          articleId: params.articleId,
          identityKey: params.identityKey,
          bucketStart,
          viewerUserId: params.viewerUserId,
          anonymousVisitorKey: params.anonymousVisitorKey,
          timestamp: params.now,
        },
      },
      { upsert: true, includeResultMetadata: true },
    ).exec();

    return Boolean(result.lastErrorObject?.upserted);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === MONGO_DUPLICATE_KEY) {
      // Lost the race to an identical request. The unique index did its job
      // and this call counts nothing.
      return false;
    }
    throw error;
  }
}

/**
 * Move the lifetime view counter (docs/DATABASE.md §3).
 *
 * Atomic `$inc`, never read-modify-write (docs/CODING-RULES.md §15). Only
 * reachable when `recordViewEvent` actually created an event, so a refresh
 * cannot count twice.
 */
export async function incrementViewCount(articleId: Types.ObjectId): Promise<void> {
  await ArticleModel.updateOne({ _id: articleId }, { $inc: { 'viewStats.totalViews': 1 } }).exec();
}

export interface EngagementTotals {
  totalViews: number;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  articleCount: number;
}

const EMPTY_TOTALS: EngagementTotals = {
  totalViews: 0,
  likeCount: 0,
  commentCount: 0,
  repostCount: 0,
  articleCount: 0,
};

function totalsPipeline(match: Record<string, unknown>): PipelineStage[] {
  return [
    { $match: match },
    {
      $group: {
        _id: null,
        totalViews: { $sum: { $ifNull: ['$viewStats.totalViews', 0] } },
        likeCount: { $sum: { $ifNull: ['$engagement.likeCount', 0] } },
        commentCount: { $sum: { $ifNull: ['$engagement.commentCount', 0] } },
        repostCount: { $sum: { $ifNull: ['$engagement.repostCount', 0] } },
        articleCount: { $sum: 1 },
      },
    },
  ];
}

async function sumTotals(match: Record<string, unknown>): Promise<EngagementTotals> {
  const [result] = (await ArticleModel.aggregate(totalsPipeline(match)).exec()) as (Omit<
    EngagementTotals,
    never
  > & { _id: null })[];

  if (!result) return { ...EMPTY_TOTALS };

  return {
    totalViews: result.totalViews,
    likeCount: result.likeCount,
    commentCount: result.commentCount,
    repostCount: result.repostCount,
    articleCount: result.articleCount,
  };
}

/** Lifetime totals across one author's published articles (decision BD-10). */
export function sumAuthorTotals(authorId: Types.ObjectId): Promise<EngagementTotals> {
  return sumTotals({ authorId, status: PUBLIC_STATUS });
}

/** Lifetime totals across every published article (decision BD-11). */
export function sumPlatformTotals(): Promise<EngagementTotals> {
  return sumTotals({ status: PUBLIC_STATUS });
}

export function countUsers(): Promise<number> {
  return UserModel.countDocuments({}).exec();
}

/**
 * One author's published articles, newest first (decision BD-10).
 *
 * The `PUBLISHED` filter is a literal, so no request shape can widen an
 * author's analytics to work that is not published (docs/PRD.md §6.1).
 */
export async function listAuthorArticles(
  authorId: Types.ObjectId,
  options: PaginationOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const filter = { authorId, status: PUBLIC_STATUS };

  const [articles, total] = await Promise.all([
    ArticleModel.find(filter)
      .sort({ 'publication.publishedAt': -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments(filter).exec(),
  ]);

  return { articles, total };
}

/**
 * Every article, most-viewed first, for the Admin table (decision BD-11).
 *
 * Unfiltered by status on purpose: an Admin already reads every article
 * through the Phase 7 publishing queue, and an unpublished article keeps the
 * lifetime views it earned while it was public. Each row carries its status,
 * so published and unpublished are distinguishable rather than conflated.
 */
export async function listAllArticlesByViews(
  options: PaginationOptions,
): Promise<{ articles: ArticleDocument[]; total: number }> {
  const [articles, total] = await Promise.all([
    ArticleModel.find({})
      .sort({ 'viewStats.totalViews': -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .exec(),
    ArticleModel.countDocuments({}).exec(),
  ]);

  return { articles, total };
}
