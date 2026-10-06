import type { Types } from 'mongoose';
import { ArticleModel } from '../modules/articles/article.model.js';
import { reconcileArticleCounters } from '../modules/analytics/reconciliation.service.js';
import { logger } from '../utils/logger.js';

/**
 * Scheduled engagement-counter reconciliation (docs/SCALABILITY.md, Phase 3).
 *
 * A schedule around the existing, unchanged reconciliation service
 * (`modules/analytics/reconciliation.service.ts`, Phase 10 decision BD-9):
 * every published article's stored like/comment/repost counters are measured
 * against the interaction records.
 *
 * Idempotent by construction. Measuring writes nothing. Correcting (only when
 * `apply` is set) `$set`s the counters to the measured values — never `$inc`
 * by the drift — so running twice, or a retry after a partial run, cannot
 * double-count: the second pass finds nothing left to change.
 */

export interface ReconcileRunResult {
  checked: number;
  drifted: number;
  corrected: number;
}

/** Ids are read in pages so a large archive never sits in memory at once. */
const PAGE_SIZE = 200;

export async function reconcilePublishedArticles(options: {
  apply: boolean;
  onProgress?: (checked: number) => Promise<void> | void;
}): Promise<ReconcileRunResult> {
  const result: ReconcileRunResult = { checked: 0, drifted: 0, corrected: 0 };
  let after: Types.ObjectId | undefined;

  for (;;) {
    const page = await ArticleModel.find({
      status: 'PUBLISHED',
      ...(after ? { _id: { $gt: after } } : {}),
    })
      .sort({ _id: 1 })
      .limit(PAGE_SIZE)
      .select({ _id: 1 })
      .lean()
      .exec();

    if (page.length === 0) break;

    for (const { _id } of page) {
      const report = await reconcileArticleCounters(_id, { apply: options.apply });
      if (!report) continue;
      result.checked += 1;
      if (!report.inSync) result.drifted += 1;
      if (report.corrected) result.corrected += 1;
    }

    after = page[page.length - 1]?._id;
    await options.onProgress?.(result.checked);
  }

  if (result.drifted > 0) {
    logger.warn(
      `Engagement reconciliation: ${String(result.drifted)} of ${String(result.checked)} articles drifted` +
        (options.apply ? `, ${String(result.corrected)} corrected.` : ' (measure only).'),
    );
  }

  return result;
}
