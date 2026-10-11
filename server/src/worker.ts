import type { Server } from 'node:http';
import { Redis } from 'ioredis';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { logger } from './utils/logger.js';
import { createShutdown } from './utils/gracefulShutdown.js';
import {
  registerSchedules,
  startHealthServer,
  startWorkers,
  type WorkerRuntime,
} from './jobs/workerRuntime.js';

/**
 * Background worker entry point (docs/SCALABILITY.md, Phase 3).
 *
 *   npm run worker            (production: node dist/worker.js)
 *
 * A separate process from the API: it processes the `email`, `publishing`
 * and `analytics` queues and owns the repeating schedules. API processes
 * only add jobs. Any number of workers may run — each job is delivered to
 * exactly one at a time, and every job is idempotent (see jobs/processors.ts).
 */

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

let runtime: WorkerRuntime | undefined;
let healthServer: Server | undefined;
let queueConnection: Redis | undefined;

const shutdown = createShutdown({
  getServer: () => healthServer,
  // Stop taking jobs and let active ones finish, within the drain deadline.
  stopBackgroundWork: async () => {
    await runtime?.close(env.SHUTDOWN_TIMEOUT_SECONDS * 1000);
    if (runtime) logger.info('Workers stopped.');
  },
  closeDatabase: disconnectDatabase,
  closeRedis: async () => {
    if (queueConnection) {
      await queueConnection.quit().catch(() => queueConnection?.disconnect());
      logger.info('Queue connection closed.');
    }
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

  if (env.REDIS_URL === undefined || !env.JOB_QUEUE_ENABLED) {
    logger.error(
      'The worker needs REDIS_URL and JOB_QUEUE_ENABLED=true — set both on the API and the worker.',
    );
    process.exit(1);
  }

  logger.info(`Core Coding Club worker starting (${env.NODE_ENV}).`);

  try {
    await connectDatabase();
  } catch (error) {
    logger.error(
      `Could not connect to MongoDB: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  }

  // The shared client (Phase 2) — used for cache invalidation after a
  // scheduled publication. Never fatal.
  await connectRedis();

  // BullMQ's own connection. Blocking job fetches need `maxRetriesPerRequest:
  // null`, and the offline queue lets the worker simply wait out a Redis
  // outage and resume, rather than fail every call. Errors are logged on
  // transitions by the workers themselves.
  queueConnection = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    connectTimeout: env.REDIS_CONNECT_TIMEOUT_MS,
    retryStrategy: (attempt) => Math.min(attempt * 200, 5_000),
  });
  let redisDown = false;
  queueConnection.on('ready', () => {
    if (redisDown) logger.info('Queue connection to Redis restored.');
    else logger.info('Queue connection to Redis ready.');
    redisDown = false;
  });
  queueConnection.on('error', (error: Error) => {
    if (!redisDown) logger.warn(`Queue connection to Redis unavailable: ${error.message}`);
    redisDown = true;
  });

  runtime = startWorkers(queueConnection);

  if (env.WORKER_HEALTH_PORT > 0) {
    healthServer = startHealthServer({
      port: env.WORKER_HEALTH_PORT,
      runtime: () => runtime,
      redisReady: () => queueConnection?.status === 'ready',
    });
    logger.info(`Worker health: http://127.0.0.1:${String(env.WORKER_HEALTH_PORT)}/health`);
  }

  // Waits for Redis if it is not up yet; the workers above already are.
  registerSchedules(queueConnection).catch((error: unknown) => {
    logger.error(
      `Could not register schedules: ${error instanceof Error ? error.message : String(error)}`,
    );
  });

  logger.info('Core Coding Club worker started: queues email, publishing, analytics.');
}

void start();
