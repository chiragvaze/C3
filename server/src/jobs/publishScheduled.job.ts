import { logger } from '../utils/logger.js';
import * as articleRepository from '../modules/articles/article.repository.js';
import { publishDueArticle } from '../modules/publishing/publishing.service.js';

/**
 * Publish scheduled articles whose time has arrived (docs/ARCHITECTURE.md §10).
 *
 * MongoDB is the only state this job has. There is no in-memory timer per
 * article and no queue to rebuild, so a restart loses nothing: the next tick
 * re-reads the collection, and an article whose time passed while the process
 * was down publishes on the first tick afterwards.
 *
 * Each article is published by its own conditional update, which is what makes
 * this safe to run on several server instances at once — whichever tick gets
 * there first is the only one that matches.
 */

/**
 * How many articles one tick will publish.
 *
 * Bounded so a long backlog after downtime drains over several ticks instead
 * of monopolising the event loop in one pass.
 */
const BATCH_LIMIT = 50;

export interface TickResult {
  /** Articles that were due when the tick queried. */
  due: number;
  /** Articles this tick actually published. */
  published: number;
  /**
   * Articles that were due but not published by this tick — either another
   * tick won the race, or the article was rescheduled or cancelled in between.
   * Not an error.
   */
  skipped: number;
  /**
   * Articles not published because the account that scheduled them no longer
   * has publishing authority; their schedules were cancelled and they are
   * `APPROVED` again (docs/SECURITY.md §6.3).
   */
  cancelled: number;
  /** Articles whose publication threw. They stay SCHEDULED and are retried. */
  failed: number;
}

/**
 * Run one pass.
 *
 * A failure on one article is caught and counted, never rethrown: the rest of
 * the batch still publishes, and because the article keeps its `SCHEDULED`
 * status the next tick retries it. Polling is the retry mechanism, so there is
 * no attempt counter and no dead-letter state.
 */
export async function publishScheduledArticles(now: Date = new Date()): Promise<TickResult> {
  const dueArticles = await articleRepository.findDueScheduled(now, BATCH_LIMIT);

  const result: TickResult = {
    due: dueArticles.length,
    published: 0,
    skipped: 0,
    cancelled: 0,
    failed: 0,
  };

  for (const article of dueArticles) {
    try {
      const outcome = await publishDueArticle(article, now);
      result[outcome] += 1;
    } catch (error) {
      result.failed += 1;
      logger.error(
        `Scheduled publication failed for article ${article.id as string}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  if (result.published > 0 || result.cancelled > 0 || result.failed > 0) {
    logger.info(
      `Scheduler tick: ${String(result.published)} published, ${String(result.skipped)} skipped, ${String(result.cancelled)} cancelled, ${String(result.failed)} failed.`,
    );
  }

  return result;
}
