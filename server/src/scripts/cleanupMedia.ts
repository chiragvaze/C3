import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { mediaStorageMode } from '../config/env.js';
import { cleanupUnusedMedia } from '../modules/media/media.service.js';
import { logger } from '../utils/logger.js';

/**
 * Remove uploaded images that no article uses any more (docs/DEPLOYMENT.md §5).
 *
 * Run with `npm run media:cleanup` in a source checkout, or
 * `node dist/scripts/cleanupMedia.js` from a build — by hand, or once a day
 * from a scheduled job (e.g. a Render Cron Job) with the API's environment.
 * Only uploads older than MEDIA_ABANDONED_UPLOAD_HOURS that appear in no
 * stored article version are removed. Safe to run repeatedly.
 *
 * Exits non-zero when any removal failed, so a scheduler surfaces it; the
 * affected records keep `lastDeleteError` and are retried on the next run.
 */
async function main(): Promise<void> {
  const mode = mediaStorageMode();
  if (mode === 'none') {
    logger.info(
      'Media cleanup: image storage is not configured (MEDIA_STORAGE=none); nothing to do.',
    );
    return;
  }

  await connectDatabase();
  try {
    const result = await cleanupUnusedMedia();
    logger.info(
      `Media cleanup (${mode}): ${String(result.examined)} examined, ${String(result.deleted)} removed, ${String(result.inUse)} still in use, ${String(result.failed)} failed.`,
    );
    if (result.failed > 0) {
      logger.warn(
        'Media cleanup: some removals failed; see lastDeleteError on those media records.',
      );
      process.exitCode = 1;
    }
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  logger.error(`Media cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
