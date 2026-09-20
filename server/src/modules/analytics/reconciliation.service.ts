import type { Types } from 'mongoose';
import { ArticleModel } from '../articles/article.model.js';
import { ArticleLikeModel, RepostModel } from '../interactions/interaction.model.js';
import { countLiveComments } from '../comments/comment.repository.js';
import { logger } from '../../utils/logger.js';
import type { CounterReconciliationDto } from './analytics.types.js';

/**
 * Engagement reconciliation (docs/DATABASE.md §7, Phase 10 decision BD-9).
 *
 * `docs/DATABASE.md` §7 states that engagement counters "are never recomputed
 * from the collections during this phase; reconciliation and aggregation
 * belong to the analytics phase" — this is that reconciliation.
 *
 * It measures `articles.engagement.*` against the interaction records those
 * counters are supposed to summarise. Phase 8's write paths are untouched:
 * nothing here runs during a like, a comment or a repost, and no scheduled
 * job invokes it. It is a diagnostic an operator can run, and correcting
 * drift is opt-in.
 *
 * Comments count only live ones: a soft-deleted comment is a tombstone and
 * Phase 8 decrements the counter when it is removed (`comment.service.ts`).
 */

export interface ReconcileOptions {
  /** Write the measured values back. Off by default: measuring is not fixing. */
  apply?: boolean;
}

/** Count what the interaction collections actually hold for one article. */
async function countActual(articleId: Types.ObjectId): Promise<{
  likeCount: number;
  commentCount: number;
  repostCount: number;
}> {
  const [likeCount, commentCount, repostCount] = await Promise.all([
    ArticleLikeModel.countDocuments({ articleId }).exec(),
    countLiveComments(articleId),
    RepostModel.countDocuments({ articleId }).exec(),
  ]);

  return { likeCount, commentCount, repostCount };
}

/**
 * Compare one article's stored counters with its interaction records.
 *
 * Returns `null` for an unknown article. `drift` is `actual - stored`, so a
 * positive number means the counter is behind what the records show.
 */
export async function reconcileArticleCounters(
  articleId: Types.ObjectId,
  options: ReconcileOptions = {},
): Promise<CounterReconciliationDto | null> {
  const article = await ArticleModel.findById(articleId).exec();
  if (!article) return null;

  const stored = {
    likeCount: article.engagement?.likeCount ?? 0,
    commentCount: article.engagement?.commentCount ?? 0,
    repostCount: article.engagement?.repostCount ?? 0,
  };

  const actual = await countActual(article._id);

  const drift = {
    likeCount: actual.likeCount - stored.likeCount,
    commentCount: actual.commentCount - stored.commentCount,
    repostCount: actual.repostCount - stored.repostCount,
  };

  const inSync = drift.likeCount === 0 && drift.commentCount === 0 && drift.repostCount === 0;

  let corrected = false;

  if (!inSync && options.apply === true) {
    // `$set` to the measured values rather than `$inc` by the drift: the
    // records are the authority here, and a concurrent interaction that
    // lands mid-reconciliation is re-counted by the next run rather than
    // double-applied by this one.
    await ArticleModel.updateOne(
      { _id: article._id },
      {
        $set: {
          'engagement.likeCount': actual.likeCount,
          'engagement.commentCount': actual.commentCount,
          'engagement.repostCount': actual.repostCount,
        },
      },
    ).exec();

    corrected = true;
    logger.warn(
      `Reconciled engagement counters for article ${article.id as string}: ` +
        `likes ${String(drift.likeCount)}, comments ${String(drift.commentCount)}, ` +
        `reposts ${String(drift.repostCount)}.`,
    );
  }

  return {
    articleId: article.id as string,
    stored,
    actual,
    drift,
    inSync,
    corrected,
  };
}

/**
 * Reconcile a set of articles, reporting one result per article that exists.
 *
 * `shareCount` is deliberately absent from every result: nothing increments
 * it (Phase 8 decision A7), so there are no records to measure it against.
 */
export async function reconcileArticles(
  articleIds: Types.ObjectId[],
  options: ReconcileOptions = {},
): Promise<CounterReconciliationDto[]> {
  const results: CounterReconciliationDto[] = [];

  for (const articleId of articleIds) {
    const result = await reconcileArticleCounters(articleId, options);
    if (result) results.push(result);
  }

  return results;
}
