import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { UnrecoverableError, type Job, type Worker } from 'bullmq';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { buildTestApp, STUDENT_REGISTRATION } from '../test/helpers.js';
import {
  FlakyEmailTransport,
  dueArticle,
  publishAuditCount,
  schedulingAdmin,
} from '../test/jobHelpers.js';
import { setEmailTransport } from '../modules/email/email.service.js';
import { UserModel } from '../modules/users/user.model.js';
import { ArticleModel } from '../modules/articles/article.model.js';
import { ArticleLikeModel } from '../modules/interactions/interaction.model.js';
import {
  isPermanentEmailFailure,
  processAnalyticsJob,
  processEmailJob,
  processPublishingJob,
  withTimeout,
} from './processors.js';
import { reconcilePublishedArticles } from './reconcileEngagement.job.js';
import { startHealthServer, type WorkerRuntime } from './workerRuntime.js';

/**
 * Job processors (docs/SCALABILITY.md, Phase 3), run directly against
 * MongoDB. The queue around them is covered by `queue.live.test.ts`.
 */

const mailbox = new FlakyEmailTransport();

function job(name: string, data: unknown = {}): Job {
  return { name, data, updateProgress: () => Promise.resolve() } as unknown as Job;
}

beforeAll(async () => {
  setEmailTransport(mailbox);
  // Registers the models the processors touch.
  await buildTestApp();
});

beforeEach(() => {
  mailbox.reset();
  mailbox.failures = 0;
  mailbox.attempts = 0;
});

async function registeredUserId(): Promise<string> {
  const app = await buildTestApp();
  await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
  mailbox.reset();
  const user = await UserModel.findOne({ email: STUDENT_REGISTRATION.email }).exec();
  return user?.id as string;
}

describe('email jobs', () => {
  it('rejects a malformed payload or unknown job as unrecoverable — never retried', async () => {
    for (const bad of [
      job('auth-email', { userId: 'not-an-id', kind: 'verification' }),
      job('auth-email', { userId: '0123456789abcdef01234567', kind: 'welcome' }),
      job('auth-email', { userId: '0123456789abcdef01234567', kind: 'verification', email: 'x' }),
      job('mystery', { userId: '0123456789abcdef01234567', kind: 'verification' }),
    ]) {
      await expect(processEmailJob(bad)).rejects.toBeInstanceOf(UnrecoverableError);
    }
  });

  it('sends on success', async () => {
    const userId = await registeredUserId();
    await expect(
      processEmailJob(job('auth-email', { userId, kind: 'verification' })),
    ).resolves.toEqual({ status: 'sent' });
    expect(mailbox.sent).toHaveLength(1);
  });

  it('a transient SMTP failure is retryable, and its reason carries no address', async () => {
    const userId = await registeredUserId();
    mailbox.failures = 1;
    mailbox.error = Object.assign(
      new Error(`Greeting never received for ${STUDENT_REGISTRATION.email}`),
      { code: 'ETIMEDOUT' },
    );

    const failure = await processEmailJob(
      job('auth-email', { userId, kind: 'verification' }),
    ).catch((error: unknown) => error as Error);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(UnrecoverableError);
    expect((failure as Error).message).toBe('Email delivery failed (Error: ETIMEDOUT).');
  });

  it('a permanent SMTP rejection (5xx) fails at once, without the server text', async () => {
    const userId = await registeredUserId();
    mailbox.failures = 1;
    mailbox.error = Object.assign(
      new Error(`550 5.1.1 <${STUDENT_REGISTRATION.email}>: Recipient address rejected`),
      { code: 'EENVELOPE', responseCode: 550 },
    );

    const failure = await processEmailJob(
      job('auth-email', { userId, kind: 'verification' }),
    ).catch((error: unknown) => error as Error);
    expect(failure).toBeInstanceOf(UnrecoverableError);
    expect((failure as Error).message).toBe('Email delivery failed (Error: EENVELOPE 550).');
    expect((failure as Error).message).not.toContain('@');
  });

  it('classifies SMTP errors', () => {
    expect(isPermanentEmailFailure({ responseCode: 550 })).toBe(true);
    expect(isPermanentEmailFailure({ code: 'EENVELOPE' })).toBe(true);
    expect(isPermanentEmailFailure({ responseCode: 421 })).toBe(false);
    expect(isPermanentEmailFailure({ code: 'ECONNECTION' })).toBe(false);
    expect(isPermanentEmailFailure({ code: 'EAUTH', responseCode: 454 })).toBe(false);
    expect(isPermanentEmailFailure(new Error('x'))).toBe(false);
  });
});

describe('publishing jobs', () => {
  it('publishes due articles, and a duplicate run publishes nothing twice', async () => {
    const admin = await schedulingAdmin();
    const id = await dueArticle('Queued Piece', admin);

    const first = await processPublishingJob(job('publish-due'));
    const second = await processPublishingJob(job('publish-due'));

    expect(first).toMatchObject({ due: 1, published: 1, failed: 0 });
    expect(second).toMatchObject({ due: 0, published: 0 });
    const article = await ArticleModel.findById(id).exec();
    expect(article?.status).toBe('PUBLISHED');
    expect(await publishAuditCount(id)).toBe(1);
  });

  it('two overlapping runs (two workers) still publish each article exactly once', async () => {
    const admin = await schedulingAdmin();
    const ids = await Promise.all(
      ['One', 'Two', 'Three'].map((t) => dueArticle(`Race ${t}`, admin)),
    );

    const [a, b] = await Promise.all([
      processPublishingJob(job('publish-due')),
      processPublishingJob(job('publish-due')),
    ]);

    expect(a.published + b.published).toBe(3);
    for (const id of ids) expect(await publishAuditCount(id)).toBe(1);
  });

  it('leaves articles that are not yet due, or no longer SCHEDULED, untouched', async () => {
    const admin = await schedulingAdmin();
    const future = await ArticleModel.create({
      authorId: new Types.ObjectId(),
      title: 'Later',
      slug: `later-${new Types.ObjectId().toString().slice(-8)}`,
      status: 'SCHEDULED',
      publication: { scheduledAt: new Date(Date.now() + 3_600_000), scheduledBy: admin },
    });
    const approved = await ArticleModel.create({
      authorId: new Types.ObjectId(),
      title: 'Approved Only',
      slug: `approved-${new Types.ObjectId().toString().slice(-8)}`,
      status: 'APPROVED',
    });

    await processPublishingJob(job('publish-due'));

    expect((await ArticleModel.findById(future.id).exec())?.status).toBe('SCHEDULED');
    expect((await ArticleModel.findById(approved.id).exec())?.status).toBe('APPROVED');
  });

  it('fails the attempt (so the queue retries) while MongoDB is unreachable, then succeeds', async () => {
    const admin = await schedulingAdmin();
    const id = await dueArticle('Outage Piece', admin);
    const uri = process.env['MONGODB_URI'] as string;

    await mongoose.disconnect();
    try {
      await expect(processPublishingJob(job('publish-due'))).rejects.toThrow();
    } finally {
      await mongoose.connect(uri);
    }

    await expect(processPublishingJob(job('publish-due'))).resolves.toMatchObject({ published: 1 });
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
  });

  it('rejects an unknown publishing job as unrecoverable', async () => {
    await expect(processPublishingJob(job('publish-everything'))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });
});

describe('engagement reconciliation jobs', () => {
  async function publishedWithLikes(stored: number, actual: number): Promise<string> {
    const article = await ArticleModel.create({
      authorId: new Types.ObjectId(),
      title: 'Counted',
      slug: `counted-${new Types.ObjectId().toString().slice(-8)}`,
      status: 'PUBLISHED',
      publication: { publishedAt: new Date() },
      engagement: { likeCount: stored, commentCount: 0, repostCount: 0, shareCount: 0 },
    });
    for (let i = 0; i < actual; i += 1) {
      await ArticleLikeModel.create({ articleId: article._id, userId: new Types.ObjectId() });
    }
    return article.id as string;
  }

  async function likeCount(id: string): Promise<number> {
    return (await ArticleModel.findById(id).exec())?.engagement?.likeCount ?? -1;
  }

  it('measures without writing by default (the documented opt-in)', async () => {
    const drifted = await publishedWithLikes(5, 2);
    await publishedWithLikes(1, 1);

    const result = await processAnalyticsJob(job('reconcile-engagement'));

    expect(result).toEqual({ checked: 2, drifted: 1, corrected: 0 });
    expect(await likeCount(drifted)).toBe(5);
  });

  it('with apply, sets counters to the measured values — and a second run changes nothing', async () => {
    const drifted = await publishedWithLikes(5, 2);

    expect(await reconcilePublishedArticles({ apply: true })).toEqual({
      checked: 1,
      drifted: 1,
      corrected: 1,
    });
    expect(await likeCount(drifted)).toBe(2);

    // Idempotent: no double-correction, no drift left.
    expect(await reconcilePublishedArticles({ apply: true })).toEqual({
      checked: 1,
      drifted: 0,
      corrected: 0,
    });
    expect(await likeCount(drifted)).toBe(2);
  });

  it('only looks at published articles, and walks past one page of them', async () => {
    await ArticleModel.create({
      authorId: new Types.ObjectId(),
      title: 'Draft',
      slug: `draft-${new Types.ObjectId().toString().slice(-8)}`,
      status: 'DRAFT',
      engagement: { likeCount: 9, commentCount: 0, repostCount: 0, shareCount: 0 },
    });
    await ArticleModel.insertMany(
      Array.from({ length: 205 }, (_, i) => ({
        authorId: new Types.ObjectId(),
        title: `Bulk ${String(i)}`,
        slug: `bulk-${String(i)}-${new Types.ObjectId().toString().slice(-6)}`,
        status: 'PUBLISHED',
        publication: { publishedAt: new Date() },
      })),
    );

    const progress: number[] = [];
    const result = await reconcilePublishedArticles({
      apply: false,
      onProgress: (checked) => {
        progress.push(checked);
      },
    });

    expect(result).toEqual({ checked: 205, drifted: 0, corrected: 0 });
    expect(progress).toEqual([200, 205]);
  });

  it('fails the attempt while MongoDB is unreachable, leaving counters untouched', async () => {
    const drifted = await publishedWithLikes(5, 2);
    const uri = process.env['MONGODB_URI'] as string;

    await mongoose.disconnect();
    try {
      await expect(reconcilePublishedArticles({ apply: true })).rejects.toThrow();
    } finally {
      await mongoose.connect(uri);
    }
    expect(await likeCount(drifted)).toBe(5);
  });
});

describe('withTimeout', () => {
  it('fails an attempt that runs too long, and passes a fast one through', async () => {
    await expect(
      withTimeout(new Promise((resolve) => setTimeout(resolve, 200)), 20, 'Slow job'),
    ).rejects.toThrow('Slow job did not finish within 20 ms.');
    await expect(withTimeout(Promise.resolve(7), 1_000, 'Fast job')).resolves.toBe(7);
  });
});

describe('worker health endpoint', () => {
  function runtime(running: boolean): WorkerRuntime {
    return {
      workers: [{ isRunning: () => running } as unknown as Worker],
      metrics: {
        email: { completed: 3, retried: 1, failed: 0 },
        publishing: { completed: 10, retried: 0, failed: 0 },
        analytics: { completed: 1, retried: 0, failed: 0 },
      },
      close: () => Promise.resolve(),
    };
  }

  async function probe(redisReady: boolean, running: boolean, path = '/health') {
    const server = startHealthServer({
      port: 0,
      runtime: () => runtime(running),
      redisReady: () => redisReady,
    });
    await new Promise((resolve) => server.once('listening', resolve));
    const { address, port } = server.address() as AddressInfo;
    try {
      const response = await fetch(`http://127.0.0.1:${String(port)}${path}`);
      return {
        address,
        status: response.status,
        body: response.status === 404 ? null : await response.json(),
      };
    } finally {
      server.close();
    }
  }

  it('is 200 with counts when Redis, MongoDB and the workers are all up — loopback only', async () => {
    const result = await probe(true, true);
    expect(result.address).toBe('127.0.0.1');
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      status: 'ok',
      redis: 'connected',
      database: 'connected',
      workers: 'running',
      jobs: { email: { completed: 3, retried: 1, failed: 0 } },
    });
  });

  it('is 503 when Redis is unavailable or the workers have stopped', async () => {
    expect((await probe(false, true)).status).toBe(503);
    expect((await probe(true, false)).status).toBe(503);
  });

  it('answers nothing else', async () => {
    expect((await probe(true, true, '/jobs')).status).toBe(404);
  });
});

afterEach(() => {
  mailbox.error = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:587'), {
    code: 'ESOCKET',
  });
});
