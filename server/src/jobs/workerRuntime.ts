import { createServer, type Server } from 'node:http';
import { Queue, Worker, type ConnectionOptions, type Job, type Processor } from 'bullmq';
import { env } from '../config/env.js';
import { isDatabaseConnected } from '../config/database.js';
import { logger } from '../utils/logger.js';
import { processAnalyticsJob, processEmailJob, processPublishingJob } from './processors.js';
import {
  JOB_NAMES,
  JOB_OPTIONS,
  QUEUE_NAMES,
  SCHEDULER_IDS,
  queuePrefix,
  type QueueName,
} from './queues.js';

/**
 * The worker process's job machinery (docs/SCALABILITY.md, Phase 3). Started
 * only by `src/worker.ts` — never by the API.
 *
 * Concurrency is deliberately low; the work is light and mostly waiting:
 * - email 2 — SMTP round-trips, kept modest so a provider is never flooded;
 * - publishing 1 — one tick at a time; a tick is one indexed query plus a
 *   conditional update per due article;
 * - analytics 1 — reconciliation reads every published article; one run at
 *   a time keeps that load bounded.
 */
export const CONCURRENCY: Record<QueueName, number> = {
  email: 2,
  publishing: 1,
  analytics: 1,
};

const PROCESSORS: Record<QueueName, Processor> = {
  email: processEmailJob,
  publishing: processPublishingJob,
  analytics: processAnalyticsJob,
};

export interface QueueMetrics {
  completed: number;
  /** Attempts that failed and will be tried again. */
  retried: number;
  /** Jobs that failed for good — attempts exhausted or unrecoverable. */
  failed: number;
}

export interface WorkerRuntime {
  workers: Worker[];
  metrics: Record<QueueName, QueueMetrics>;
  /** Wait for active jobs to finish, up to `deadlineMs`; then stop regardless. */
  close(deadlineMs: number): Promise<void>;
}

function summarize(result: unknown): string {
  if (result === undefined || result === null) return '';
  try {
    return ` ${JSON.stringify(result)}`;
  } catch {
    return '';
  }
}

/** Retries left after this failure? An `UnrecoverableError` never retries. */
function willRetry(job: Job, error: Error): boolean {
  if (error.name === 'UnrecoverableError') return false;
  return job.attemptsMade < (job.opts.attempts ?? 1);
}

export function startWorkers(connection: ConnectionOptions): WorkerRuntime {
  const metrics = Object.fromEntries(
    Object.values(QUEUE_NAMES).map((name) => [name, { completed: 0, retried: 0, failed: 0 }]),
  ) as Record<QueueName, QueueMetrics>;

  const workers = Object.values(QUEUE_NAMES).map((name) => {
    const worker = new Worker(name, PROCESSORS[name], {
      connection,
      prefix: queuePrefix(),
      concurrency: CONCURRENCY[name],
    });

    // Lifecycle logging: ids and outcomes only — never payload contents.
    worker.on('active', (job) => {
      logger.debug(
        `[${name}] ${job.name} #${String(job.id)} started (attempt ${String(job.attemptsMade + 1)}).`,
      );
    });
    worker.on('completed', (job, result) => {
      metrics[name].completed += 1;
      logger.info(`[${name}] ${job.name} #${String(job.id)} completed.${summarize(result)}`);
    });
    worker.on('failed', (job, error) => {
      if (job && willRetry(job, error)) {
        metrics[name].retried += 1;
        logger.warn(
          `[${name}] ${job.name} #${String(job.id)} attempt ${String(job.attemptsMade)}/${String(
            job.opts.attempts ?? 1,
          )} failed; will retry: ${error.message}`,
        );
        return;
      }
      metrics[name].failed += 1;
      logger.error(
        `[${name}] ${job?.name ?? 'job'} #${String(job?.id)} failed permanently after ${String(
          job?.attemptsMade ?? 0,
        )} attempt(s): ${error.message}`,
      );
    });
    worker.on('stalled', (jobId) => {
      logger.warn(
        `[${name}] job #${jobId} stalled (its worker stopped); it will be processed again.`,
      );
    });
    // Connection problems: logged, never thrown — BullMQ keeps reconnecting.
    worker.on('error', (error) => {
      logger.error(`[${name}] worker error: ${error.message}`);
    });

    return worker;
  });

  return {
    workers,
    metrics,
    async close(deadlineMs: number) {
      // `close()` stops taking new jobs and waits for active ones.
      const graceful = Promise.all(workers.map((worker) => worker.close())).then(() => true);
      const deadline = new Promise<false>((resolve) => {
        setTimeout(() => {
          resolve(false);
        }, deadlineMs).unref();
      });

      if (!(await Promise.race([graceful, deadline]))) {
        logger.warn(
          `Jobs still running after ${String(deadlineMs)} ms; stopping anyway. ` +
            'They will be picked up again as stalled jobs.',
        );
        await Promise.all(workers.map((worker) => worker.close(true)));
      }
    },
  };
}

/**
 * Register the repeating jobs. Upserts by fixed id, so any number of workers
 * starting up maintain one schedule each, not one per worker; a disabled
 * schedule is removed.
 */
export async function registerSchedules(connection: ConnectionOptions): Promise<void> {
  const publishing = new Queue(QUEUE_NAMES.publishing, { connection, prefix: queuePrefix() });
  const analytics = new Queue(QUEUE_NAMES.analytics, { connection, prefix: queuePrefix() });

  try {
    if (env.PUBLISH_SCHEDULER_ENABLED) {
      await publishing.upsertJobScheduler(
        SCHEDULER_IDS.publishDue,
        { every: env.PUBLISH_SCHEDULER_INTERVAL_SECONDS * 1000 },
        { name: JOB_NAMES.publishDue, data: {}, opts: JOB_OPTIONS.publishing },
      );
      logger.info(
        `Publication schedule: every ${String(env.PUBLISH_SCHEDULER_INTERVAL_SECONDS)}s.`,
      );
    } else {
      await publishing.removeJobScheduler(SCHEDULER_IDS.publishDue);
      logger.info('Publication schedule disabled (PUBLISH_SCHEDULER_ENABLED=false).');
    }

    if (env.ENGAGEMENT_RECONCILE_ENABLED) {
      await analytics.upsertJobScheduler(
        SCHEDULER_IDS.reconcileEngagement,
        { every: env.ENGAGEMENT_RECONCILE_INTERVAL_MINUTES * 60 * 1000 },
        { name: JOB_NAMES.reconcileEngagement, data: {}, opts: JOB_OPTIONS.analytics },
      );
      logger.info(
        `Engagement reconciliation schedule: every ${String(
          env.ENGAGEMENT_RECONCILE_INTERVAL_MINUTES,
        )} min (${env.ENGAGEMENT_RECONCILE_APPLY ? 'correcting drift' : 'measure only'}).`,
      );
    } else {
      await analytics.removeJobScheduler(SCHEDULER_IDS.reconcileEngagement);
      logger.info('Engagement reconciliation schedule disabled.');
    }
  } finally {
    await Promise.all([publishing.close(), analytics.close()]);
  }
}

/**
 * Loopback-only health endpoint for the worker (container health checks).
 * 200 while it can do its job — Redis and MongoDB both reachable — else 503.
 * Reports counts, never job contents.
 */
export function startHealthServer(options: {
  port: number;
  runtime: () => WorkerRuntime | undefined;
  redisReady: () => boolean;
}): Server {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || (req.url !== '/health' && req.url !== '/ready')) {
      res.writeHead(404).end();
      return;
    }

    const runtime = options.runtime();
    const redis = options.redisReady();
    const database = isDatabaseConnected();
    const running = runtime?.workers.every((worker) => worker.isRunning()) ?? false;
    const ok = redis && database && running;

    res.writeHead(ok ? 200 : 503, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(
      JSON.stringify({
        status: ok ? 'ok' : 'degraded',
        redis: redis ? 'connected' : 'unavailable',
        database: database ? 'connected' : 'unavailable',
        workers: running ? 'running' : 'stopped',
        uptimeSeconds: Math.floor(process.uptime()),
        jobs: runtime?.metrics ?? null,
      }),
    );
  });

  server.listen(options.port, '127.0.0.1');
  return server;
}
