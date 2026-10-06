import { Queue, type JobsOptions } from 'bullmq';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getRedis, getRedisConnection } from '../config/redis.js';
import { logger } from '../utils/logger.js';

/**
 * Background job queues (docs/SCALABILITY.md, Phase 3).
 *
 * Three queues on the existing Redis, one per kind of work, so each has its
 * own retry policy and worker concurrency:
 *
 *   email       verification and password-reset emails
 *   publishing  the scheduled-publication tick
 *   analytics   engagement-counter reconciliation
 *
 * Payloads carry identifiers only. No password, token, secret or email
 * address is ever written to a job: the worker loads what it needs from
 * MongoDB, the source of truth, when the job runs.
 *
 * API processes only *add* jobs (here). Jobs are processed exclusively by the
 * worker process (`src/worker.ts`); nothing in the API starts a worker.
 */

export const QUEUE_NAMES = {
  email: 'email',
  publishing: 'publishing',
  analytics: 'analytics',
} as const;
export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const JOB_NAMES = {
  authEmail: 'auth-email',
  publishDue: 'publish-due',
  reconcileEngagement: 'reconcile-engagement',
} as const;

/** Stable ids for the repeating jobs; every worker upserts the same ones. */
export const SCHEDULER_IDS = {
  publishDue: 'publish-due-articles',
  reconcileEngagement: 'reconcile-engagement-counters',
} as const;

/** BullMQ keys live under the application's prefix: `ccc:bull:<queue>:…`. */
export function queuePrefix(): string {
  return `${env.REDIS_KEY_PREFIX.replace(/:+$/, '')}:bull`;
}

// ---------------------------------------------------------------------------
// Payloads
// ---------------------------------------------------------------------------

export const AUTH_EMAIL_KINDS = ['verification', 'password-reset'] as const;
export type AuthEmailKind = (typeof AUTH_EMAIL_KINDS)[number];

/** A user id and which email to send. Nothing else. */
export const authEmailJobSchema = z.strictObject({
  userId: z.string().regex(/^[a-f0-9]{24}$/, 'userId must be an ObjectId.'),
  kind: z.enum(AUTH_EMAIL_KINDS),
});
export type AuthEmailJobData = z.infer<typeof authEmailJobSchema>;

// ---------------------------------------------------------------------------
// Retry, backoff, retention and time limits
// ---------------------------------------------------------------------------

const HOUR_S = 60 * 60;
const DAY_S = 24 * HOUR_S;

/**
 * Per-queue job options.
 *
 * Retention keeps a bounded recent history for inspection — never every job
 * forever. Failed jobs are kept longer than completed ones: they are the
 * record of a final failure.
 */
export const JOB_OPTIONS: Record<QueueName, JobsOptions> = {
  // SMTP outages are usually short: 5 attempts over ~7.5 minutes
  // (30 s, 1 min, 2 min, 4 min). Every attempt issues a fresh token with the
  // full lifetime, so a late success still carries a usable link.
  email: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 30_000 },
    removeOnComplete: { age: DAY_S, count: 1_000 },
    removeOnFail: { age: 7 * DAY_S, count: 5_000 },
  },
  // A failed tick only means the next tick does the work; a few quick retries
  // cover a brief database blip without overlapping the next interval much.
  publishing: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { count: 100 },
    removeOnFail: { age: 7 * DAY_S, count: 1_000 },
  },
  analytics: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 60_000 },
    removeOnComplete: { count: 50 },
    removeOnFail: { age: 7 * DAY_S, count: 500 },
  },
};

/**
 * Longest one attempt may run before it is failed (and retried). Generous
 * relative to the real work — the SMTP transport's own timeouts end a stuck
 * delivery well before the email limit.
 */
export const JOB_TIMEOUT_MS: Record<QueueName, number> = {
  email: 60_000,
  publishing: 2 * 60_000,
  analytics: 15 * 60_000,
};

// ---------------------------------------------------------------------------
// Producers (API side)
// ---------------------------------------------------------------------------

let emailQueue: Queue | undefined;
/** Test seam: anything with BullMQ's `add` signature. */
let emailQueueOverride: Pick<Queue, 'add'> | undefined;

function getEmailQueue(): Pick<Queue, 'add'> | undefined {
  if (emailQueueOverride) return emailQueueOverride;

  // Only while Redis is actually answering: a queue bound to a dead
  // connection would fail anyway, and the caller has a fallback.
  if (!getRedis()) return undefined;
  const connection = getRedisConnection();
  if (!connection) return undefined;

  emailQueue ??= new Queue(QUEUE_NAMES.email, {
    connection,
    prefix: queuePrefix(),
    defaultJobOptions: JOB_OPTIONS.email,
  });
  return emailQueue;
}

export function isJobQueueEnabled(): boolean {
  return env.JOB_QUEUE_ENABLED || emailQueueOverride !== undefined;
}

/**
 * Queue a verification or password-reset email.
 *
 * Resolves `true` once the job is stored in Redis — queued, not delivered —
 * and `false` if it could not be queued, so the caller can fall back to
 * sending inline rather than losing the email.
 *
 * Deduplicated per (kind, user) while a job is still pending: a second click
 * while the first email is queued or retrying adds nothing, and the pending
 * job will deliver a fresh, valid link.
 */
export async function enqueueAuthEmail(data: AuthEmailJobData): Promise<boolean> {
  const queue = getEmailQueue();
  if (!queue) return false;

  try {
    await queue.add(JOB_NAMES.authEmail, authEmailJobSchema.parse(data), {
      deduplication: { id: `${data.kind}:${data.userId}` },
    });
    return true;
  } catch (error) {
    logger.warn(
      `Could not queue ${data.kind} email for user ${data.userId}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return false;
  }
}

/** Close the producers during shutdown. The shared Redis connection is closed separately. */
export async function closeQueues(): Promise<void> {
  const queue = emailQueue;
  emailQueue = undefined;
  if (queue) await queue.close().catch(() => undefined);
}

/** Test seam. */
export function setEmailQueueForTests(queue: Pick<Queue, 'add'> | undefined): void {
  emailQueueOverride = queue;
}
