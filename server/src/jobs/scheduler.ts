import { env, isTest } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { publishScheduledArticles } from './publishScheduled.job.js';

/**
 * Background job lifecycle (docs/ARCHITECTURE.md §10).
 *
 * A plain `setInterval` poll over MongoDB. No job-queue dependency is
 * introduced: the schedule already lives durably in `publication.scheduledAt`,
 * so a queue would only duplicate state that the database already holds
 * (docs/CODING-RULES.md §21, §22).
 *
 * Started from `server.ts` after the database connection succeeds — never from
 * `createApp()`, because the test suite builds the app directly and must not
 * acquire a timer.
 */

let timer: NodeJS.Timeout | undefined;
/** Guards against a slow tick overlapping the next one. */
let running = false;
/** Resolves when an in-flight tick finishes, so shutdown can wait for it. */
let inFlight: Promise<unknown> = Promise.resolve();

async function tick(): Promise<void> {
  if (running) {
    logger.debug('Scheduler tick still running; skipping this interval.');
    return;
  }

  running = true;
  try {
    await publishScheduledArticles();
  } catch (error) {
    // A tick must never take the process down: the articles keep their
    // SCHEDULED status and the next interval retries them.
    logger.error(
      `Scheduler tick failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    running = false;
  }
}

/**
 * Start the scheduler.
 *
 * Disabled automatically under `NODE_ENV=test` so the suite can drive
 * `publishScheduledArticles` directly and stay deterministic, and disableable
 * in any environment through `PUBLISH_SCHEDULER_ENABLED`.
 */
export function startScheduler(): void {
  if (timer) return;

  if (isTest || !env.PUBLISH_SCHEDULER_ENABLED) {
    logger.info('Publication scheduler is disabled.');
    return;
  }

  const intervalMs = env.PUBLISH_SCHEDULER_INTERVAL_SECONDS * 1000;

  timer = setInterval(() => {
    inFlight = tick();
    void inFlight;
  }, intervalMs);

  // Do not hold the event loop open on the scheduler's account.
  timer.unref();

  logger.info(
    `Publication scheduler started (every ${String(env.PUBLISH_SCHEDULER_INTERVAL_SECONDS)}s).`,
  );

  // Catch up immediately on anything that fell due while the process was down,
  // rather than waiting a full interval.
  inFlight = tick();
  void inFlight;
}

/** Stop the scheduler and wait for any tick already in progress. */
export async function stopScheduler(): Promise<void> {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
    logger.info('Publication scheduler stopped.');
  }

  await inFlight;
}
