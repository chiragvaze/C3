import { UnrecoverableError, type Job } from 'bullmq';
import { env } from '../config/env.js';
import {
  processAuthEmailJob,
  type AuthEmailJobOutcome,
} from '../modules/auth/authEmail.service.js';
import { publishScheduledArticles, type TickResult } from './publishScheduled.job.js';
import { reconcilePublishedArticles, type ReconcileRunResult } from './reconcileEngagement.job.js';
import { JOB_NAMES, JOB_TIMEOUT_MS, authEmailJobSchema } from './queues.js';

/**
 * What each job does (docs/SCALABILITY.md, Phase 3). Plain functions of a
 * job, so they are testable without a queue; `workerRuntime.ts` wires them to
 * BullMQ.
 *
 * Errors decide what happens next:
 * - a thrown `UnrecoverableError` fails the job at once — a payload that will
 *   never validate, or an SMTP rejection that no retry can change;
 * - any other error is retried with the queue's backoff until its attempts
 *   run out, then kept as a failed job (the record of the final failure).
 */

export class JobTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`${label} did not finish within ${String(ms)} ms.`);
    this.name = 'JobTimeoutError';
  }
}

/**
 * Fail an attempt that runs too long, so the queue can retry it. The work is
 * not cancelled; every job here is safe to overlap with its own retry (see
 * each processor), and the SMTP transport's own timeouts end a stuck
 * delivery long before the email limit.
 */
export async function withTimeout<T>(work: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new JobTimeoutError(label, ms));
    }, ms);
    timer.unref();
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

interface SmtpLikeError {
  code?: unknown;
  responseCode?: unknown;
}

/**
 * An SMTP failure no retry can fix: the server rejected the message or the
 * recipient permanently (5xx), or the envelope itself is invalid. Connection
 * errors, timeouts and 4xx "try later" replies are transient.
 */
export function isPermanentEmailFailure(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, responseCode } = error as SmtpLikeError;
  if (code === 'EENVELOPE') return true;
  return typeof responseCode === 'number' && responseCode >= 500 && responseCode < 600;
}

/**
 * Describe a delivery failure without its message. SMTP server replies often
 * quote the recipient address, and the failure reason is stored with the job
 * in Redis, so only the error class and codes are kept.
 */
function describeEmailFailure(error: unknown): string {
  if (error instanceof JobTimeoutError) return error.message;
  const { code, responseCode } = (
    typeof error === 'object' && error !== null ? error : {}
  ) as SmtpLikeError;
  const name = error instanceof Error ? error.name : 'Error';
  const parts = [
    typeof code === 'string' ? code : undefined,
    typeof responseCode === 'number' ? String(responseCode) : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
  return `Email delivery failed (${name}${parts ? `: ${parts}` : ''}).`;
}

/**
 * `email` queue — verification / password-reset.
 *
 * Duplicates and retries are safe: every attempt invalidates the user's
 * earlier unused tokens of this kind before issuing its own, so whatever
 * happens the only working link is the newest one sent.
 */
export async function processEmailJob(job: Job): Promise<AuthEmailJobOutcome> {
  if (job.name !== JOB_NAMES.authEmail)
    throw new UnrecoverableError(`Unknown email job "${job.name}".`);

  const parsed = authEmailJobSchema.safeParse(job.data);
  if (!parsed.success) throw new UnrecoverableError('Invalid email job payload.');

  try {
    return await withTimeout(processAuthEmailJob(parsed.data), JOB_TIMEOUT_MS.email, 'Email job');
  } catch (error) {
    const description = describeEmailFailure(error);
    if (isPermanentEmailFailure(error)) throw new UnrecoverableError(description);
    throw new Error(description);
  }
}

/**
 * `publishing` queue — one scheduler tick. Running twice, or alongside a
 * retry, cannot publish an article twice: each publication is a conditional
 * update that only matches while the article is still SCHEDULED and due.
 */
export async function processPublishingJob(job: Job): Promise<TickResult> {
  if (job.name !== JOB_NAMES.publishDue) {
    throw new UnrecoverableError(`Unknown publishing job "${job.name}".`);
  }
  return withTimeout(
    publishScheduledArticles(new Date()),
    JOB_TIMEOUT_MS.publishing,
    'Publishing tick',
  );
}

/** `analytics` queue — engagement reconciliation; idempotent (see the job). */
export async function processAnalyticsJob(job: Job): Promise<ReconcileRunResult> {
  if (job.name !== JOB_NAMES.reconcileEngagement) {
    throw new UnrecoverableError(`Unknown analytics job "${job.name}".`);
  }
  return withTimeout(
    reconcilePublishedArticles({
      apply: env.ENGAGEMENT_RECONCILE_APPLY,
      onProgress: (checked) => job.updateProgress(checked),
    }),
    JOB_TIMEOUT_MS.analytics,
    'Engagement reconciliation',
  );
}
