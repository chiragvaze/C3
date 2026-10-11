import type { Server } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { connectRedis, disconnectRedis, isRedisConfigured } from './config/redis.js';
import { startScheduler, stopScheduler } from './jobs/scheduler.js';
import { ensureInitialCategories } from './modules/categories/category.seed.js';
import { reportAdminBootstrapStatus } from './modules/bootstrap/bootstrap.service.js';
import { logger } from './utils/logger.js';
import { createShutdown } from './utils/gracefulShutdown.js';
import { closeQueues } from './jobs/queues.js';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

let httpServer: Server | undefined;

// Readiness fails first, then HTTP drains while the scheduler finishes its
// current tick, then MongoDB and Redis close (utils/gracefulShutdown.ts).
const shutdown = createShutdown({
  getServer: () => httpServer,
  stopBackgroundWork: stopScheduler,
  closeDatabase: disconnectDatabase,
  // Queue producers share the Redis connection, so they close first.
  closeRedis: async () => {
    await closeQueues();
    await disconnectRedis();
  },
  exit: (code) => process.exit(code),
  drainTimeoutMs: env.SHUTDOWN_TIMEOUT_SECONDS * 1000,
});

function registerProcessHandlers(): void {
  for (const signal of SHUTDOWN_SIGNALS) {
    process.on(signal, () => {
      void shutdown(signal, 0);
    });
  }

  process.on('unhandledRejection', (reason: unknown) => {
    logger.error(
      `Unhandled promise rejection: ${reason instanceof Error ? reason.message : String(reason)}`,
    );
    void shutdown('unhandledRejection', 1);
  });

  process.on('uncaughtException', (error: Error) => {
    logger.error(`Uncaught exception: ${error.message}`);
    void shutdown('uncaughtException', 1);
  });
}

async function start(): Promise<void> {
  registerProcessHandlers();

  try {
    await connectDatabase();
  } catch (error) {
    // Fail fast: starting without a database would only produce confusing
    // runtime failures later.
    logger.error(
      `Could not connect to MongoDB: ${error instanceof Error ? error.message : String(error)}`,
    );
    logger.error('Check MONGODB_URI in server/.env and that MongoDB is reachable.');
    process.exit(1);
  }

  // Optional and never fatal: without Redis the API runs with per-process
  // rate limits and no response cache (config/redis.ts).
  await connectRedis();

  // A brand-new database gets the documented initial categories; an existing
  // one is left exactly as it is. Not fatal: the API is still useful without
  // them, and the failure is logged for the operator.
  try {
    await ensureInitialCategories();
  } catch (error) {
    logger.error(
      `Could not initialise categories: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // An open Admin bootstrap is meant to be temporary; say so on every start.
  try {
    await reportAdminBootstrapStatus();
  } catch (error) {
    logger.error(
      `Could not check admin bootstrap status: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // Only once the database is reachable: the scheduler's first action is a
  // query, and `createApp()` deliberately does not start it.
  //
  // With the job queue enabled (Phase 3) the schedule belongs to the worker
  // process alone, so API replicas no longer poll; emails are queued too.
  if (env.JOB_QUEUE_ENABLED) {
    logger.info('Job queue enabled: emails are queued and scheduled jobs run in the worker.');
  } else {
    startScheduler();
  }

  const app = createApp();

  httpServer = app.listen(env.PORT, () => {
    logger.info(`Core Coding Club API listening on port ${env.PORT} (${env.NODE_ENV}).`);
    logger.info(`Health check: http://localhost:${env.PORT}/api/health`);
    logger.info(`Readiness check: http://localhost:${env.PORT}/ready`);
    logger.info(`Allowed CORS origin: ${env.CLIENT_URL}`);
    // Say where rate-limit counters live so a scaled deployment can be checked.
    const fallback = `each ceiling divided across ${String(env.RATE_LIMIT_INSTANCE_COUNT)} instance(s) (RATE_LIMIT_INSTANCE_COUNT)`;
    logger.info(
      isRedisConfigured()
        ? `Rate limits: shared through Redis; while Redis is unavailable, per-process with ${fallback}.`
        : `Rate limits: per-process counters, ${fallback}.`,
    );
  });

  httpServer.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${env.PORT} is already in use.`);
      process.exit(1);
    }
    logger.error(`HTTP server error: ${error.message}`);
    process.exit(1);
  });
}

void start();
