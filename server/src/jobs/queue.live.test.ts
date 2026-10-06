import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import mongoose from 'mongoose';
import { Redis } from 'ioredis';
import { Queue, Worker, type JobsOptions } from 'bullmq';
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
import { AuthTokenModel } from '../modules/auth/authToken.model.js';
import { JOB_NAMES, QUEUE_NAMES, queuePrefix, setEmailQueueForTests } from './queues.js';
import { processEmailJob } from './processors.js';
import { registerSchedules, startWorkers, type WorkerRuntime } from './workerRuntime.js';

/**
 * The queue end to end against a real Redis (docs/SCALABILITY.md, Phase 3):
 * API request → Redis (BullMQ) → worker → MongoDB / SMTP.
 *
 * Opt-in — BullMQ runs Lua scripts that need a real Redis server:
 *   docker run -d --rm -p 127.0.0.1:6390:6379 redis:7-alpine redis-server --maxmemory-policy noeviction
 *   REDIS_TEST_URL=redis://127.0.0.1:6390 npx vitest run src/jobs/queue.live.test.ts
 * Every queue it uses is obliterated before and after each test.
 *
 * Workers run in this test process only because a test needs them; the API
 * process itself never starts one (see apiBoundary.test.ts).
 */

const url = process.env['REDIS_TEST_URL'];

/** Production policy shapes, with test-speed backoff. */
const FAST_EMAIL: JobsOptions = {
  attempts: 3,
  backoff: { type: 'fixed', delay: 100 },
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 100 },
};

const mailbox = new FlakyEmailTransport();
const connections: Redis[] = [];
let app: Express;
let runtime: WorkerRuntime | undefined;

function connect(options: { blocking?: boolean } = {}): Redis {
  const client = new Redis(url as string, options.blocking ? { maxRetriesPerRequest: null } : {});
  client.on('error', () => undefined);
  connections.push(client);
  return client;
}

function queue(name: string, defaultJobOptions: JobsOptions = FAST_EMAIL): Queue {
  return new Queue(name, { connection: connect(), prefix: queuePrefix(), defaultJobOptions });
}

async function waitFor<T>(
  probe: () => Promise<T> | T,
  accept: (value: T) => boolean,
  timeoutMs = 10_000,
): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await probe();
    if (accept(value)) return value;
    if (Date.now() - started > timeoutMs)
      throw new Error(`Timed out; last value ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function obliterateAll(): Promise<void> {
  for (const name of Object.values(QUEUE_NAMES)) {
    const q = queue(name);
    await q.obliterate({ force: true });
    await q.close();
  }
}

async function unusedTokens(type: 'EMAIL_VERIFICATION' | 'PASSWORD_RESET'): Promise<number> {
  return AuthTokenModel.countDocuments({ type, usedAt: null }).exec();
}

describe.skipIf(url === undefined)('job queue against a live Redis', () => {
  beforeAll(async () => {
    setEmailTransport(mailbox);
    app = await buildTestApp();
  });

  beforeEach(async () => {
    mailbox.reset();
    mailbox.failures = 0;
    mailbox.attempts = 0;
    mailbox.delayMs = 0;
    mailbox.error = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:587'), {
      code: 'ESOCKET',
    });
    await obliterateAll();
  });

  afterEach(async () => {
    setEmailQueueForTests(undefined);
    await runtime?.close(5_000);
    runtime = undefined;
    await obliterateAll();
  });

  afterAll(async () => {
    await Promise.all(connections.map((client) => client.quit().catch(() => undefined)));
  });

  it('API #1 and API #2 both queue; one worker delivers both; the links work', async () => {
    const api1 = queue(QUEUE_NAMES.email);
    const api2 = queue(QUEUE_NAMES.email);

    setEmailQueueForTests(api1);
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
    setEmailQueueForTests(api2);
    await request(app)
      .post('/api/auth/register')
      .send({
        ...STUDENT_REGISTRATION,
        email: 'second.user@vcet.edu.in',
        username: 'second.user',
        collegeId: 'S2',
      })
      .expect(201);

    // Both requests returned before any email existed.
    expect(mailbox.attempts).toBe(0);
    expect(await api1.getJobCounts('waiting')).toMatchObject({ waiting: 2 });

    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => mailbox.sent.length,
      (n) => n === 2,
    );
    await waitFor(
      () => runtime?.metrics.email.completed ?? 0,
      (n) => n === 2,
    );

    const recipients = mailbox.sent.map((email) => email.to).sort();
    expect(recipients).toEqual(['asha.patil@vcet.edu.in', 'second.user@vcet.edu.in']);
    for (const email of mailbox.sent) {
      const token = new URL(/https?:\/\/\S+/.exec(email.text)?.[0] ?? '').searchParams.get('token');
      await request(app).post('/api/auth/verify-email').send({ token }).expect(200);
    }
  });

  it('a queued job survives the API that created it', async () => {
    const api = queue(QUEUE_NAMES.email);
    setEmailQueueForTests(api);
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
    // The "API" goes away entirely before any worker exists.
    setEmailQueueForTests(undefined);
    await api.close();

    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => mailbox.sent.length,
      (n) => n === 1,
    );
  });

  it('retries SMTP failures with backoff, then succeeds; only the final link is valid', async () => {
    mailbox.failures = 2;
    setEmailQueueForTests(queue(QUEUE_NAMES.email));
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => runtime?.metrics.email.completed ?? 0,
      (n) => n === 1,
    );

    expect(mailbox.attempts).toBe(3);
    expect(runtime.metrics.email).toEqual({ completed: 1, retried: 2, failed: 0 });
    expect(await unusedTokens('EMAIL_VERIFICATION')).toBe(1);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);
  });

  it('records a final failure after the last attempt, with no address in the stored reason', async () => {
    mailbox.failures = 99;
    const q = queue(QUEUE_NAMES.email);
    setEmailQueueForTests(q);
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => runtime?.metrics.email.failed ?? 0,
      (n) => n === 1,
    );

    const [failed] = await q.getFailed();
    expect(failed?.attemptsMade).toBe(3);
    expect(failed?.failedReason).toBe('Email delivery failed (Error: ESOCKET).');
    expect(JSON.stringify(failed?.data)).not.toContain('@');
    expect(runtime.metrics.email).toEqual({ completed: 0, retried: 2, failed: 1 });
  });

  it('a permanent SMTP rejection fails after one attempt instead of retrying', async () => {
    mailbox.failures = 99;
    mailbox.error = Object.assign(new Error('550 mailbox unavailable'), { responseCode: 550 });
    setEmailQueueForTests(queue(QUEUE_NAMES.email));
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => runtime?.metrics.email.failed ?? 0,
      (n) => n === 1,
    );
    expect(mailbox.attempts).toBe(1);
    expect(runtime.metrics.email.retried).toBe(0);
  });

  it('deduplicates repeated requests while the first job is pending', async () => {
    const q = queue(QUEUE_NAMES.email);
    setEmailQueueForTests(q);
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);
    await UserModel.updateOne({}, { $set: { emailVerified: true } }).exec();

    for (let i = 0; i < 3; i += 1) {
      await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: STUDENT_REGISTRATION.email })
        .expect(200);
    }

    const jobs = await q.getJobs(['waiting']);
    expect(jobs.map((job) => job.data.kind).sort()).toEqual(['password-reset', 'verification']);

    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => runtime?.metrics.email.completed ?? 0,
      (n) => n === 2,
    );
    expect(await unusedTokens('PASSWORD_RESET')).toBe(1);
  });

  it('a job whose worker crashes mid-run is picked up by another worker', async () => {
    const q = queue(QUEUE_NAMES.email);
    setEmailQueueForTests(q);
    await request(app).post('/api/auth/register').send(STUDENT_REGISTRATION).expect(201);

    // Worker A takes the job and dies before finishing it.
    mailbox.delayMs = 1_500;
    const crashing = new Worker(QUEUE_NAMES.email, processEmailJob, {
      connection: connect({ blocking: true }),
      prefix: queuePrefix(),
      lockDuration: 500,
      // The stalled-check interval is cluster-wide (a marker in Redis), so the
      // crashing worker's setting matters too; production uses the 30 s default.
      stalledInterval: 200,
    });
    await waitFor(
      () => mailbox.attempts,
      (n) => n === 1,
    );
    await crashing.close(true);
    mailbox.delayMs = 0;

    // Worker B notices the expired lock and runs the job again.
    const rescuer = new Worker(QUEUE_NAMES.email, processEmailJob, {
      connection: connect({ blocking: true }),
      prefix: queuePrefix(),
      lockDuration: 500,
      stalledInterval: 200,
    });
    let stalled = 0;
    rescuer.on('stalled', () => {
      stalled += 1;
    });
    try {
      const [done] = await waitFor(
        () => q.getCompleted(),
        (jobs) => jobs.length === 1,
      );
      expect(stalled).toBe(1);
      expect(done?.returnvalue).toEqual({ status: 'sent' });
      // However many emails went out, exactly one link is still valid.
      await waitFor(
        () => mailbox.sent.length,
        (n) => n >= 1,
        5_000,
      );
      expect(await unusedTokens('EMAIL_VERIFICATION')).toBe(1);
    } finally {
      await rescuer.close();
    }
  });

  it('runs the publishing tick in the worker: publishes once even when the job runs twice', async () => {
    const admin = await schedulingAdmin();
    const id = await dueArticle('Worker Piece', admin);
    const publishing = queue(QUEUE_NAMES.publishing, { attempts: 3 });

    await publishing.add(JOB_NAMES.publishDue, {});
    await publishing.add(JOB_NAMES.publishDue, {});
    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => runtime?.metrics.publishing.completed ?? 0,
      (n) => n === 2,
    );

    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
    expect(await publishAuditCount(id)).toBe(1);
    const results = (await publishing.getCompleted()).map((job) => job.returnvalue.published);
    expect(results.sort()).toEqual([0, 1]);
  });

  it('retries a publishing tick that fails while MongoDB is down, and it then succeeds', async () => {
    const admin = await schedulingAdmin();
    const id = await dueArticle('Retried Piece', admin);
    const uri = process.env['MONGODB_URI'] as string;
    const publishing = queue(QUEUE_NAMES.publishing, {
      attempts: 5,
      backoff: { type: 'fixed', delay: 300 },
    });

    await mongoose.disconnect();
    await publishing.add(JOB_NAMES.publishDue, {});
    runtime = startWorkers(connect({ blocking: true }));
    await waitFor(
      () => runtime?.metrics.publishing.retried ?? 0,
      (n) => n >= 1,
    );
    await mongoose.connect(uri);

    await waitFor(
      () => runtime?.metrics.publishing.completed ?? 0,
      (n) => n === 1,
    );
    expect((await ArticleModel.findById(id).exec())?.status).toBe('PUBLISHED');
    expect(runtime.metrics.publishing.failed).toBe(0);
  });

  it('two workers starting up register one schedule per job, not two', async () => {
    await registerSchedules(connect({ blocking: true }));
    await registerSchedules(connect({ blocking: true }));

    const publishing = queue(QUEUE_NAMES.publishing);
    const analytics = queue(QUEUE_NAMES.analytics);
    const [publishSchedules, analyticsSchedules] = await Promise.all([
      publishing.getJobSchedulers(),
      analytics.getJobSchedulers(),
    ]);

    expect(publishSchedules.map((s) => [s.key, s.every])).toEqual([
      ['publish-due-articles', 60_000],
    ]);
    expect(analyticsSchedules.map((s) => [s.key, s.every])).toEqual([
      ['reconcile-engagement-counters', 3_600_000],
    ]);
  });

  it('a worker whose Redis is unreachable logs and waits — it does not crash', async () => {
    const deadEnd: Server = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) => deadEnd.listen(0, '127.0.0.1', resolve));
    const { port } = deadEnd.address() as AddressInfo;
    const unreachable = new Redis({
      host: '127.0.0.1',
      port,
      maxRetriesPerRequest: null,
      retryStrategy: () => 100,
    });
    unreachable.on('error', () => undefined);

    const errors: string[] = [];
    const worker = new Worker(QUEUE_NAMES.email, processEmailJob, {
      connection: unreachable,
      prefix: queuePrefix(),
    });
    worker.on('error', (error) => errors.push(error.message));
    try {
      await new Promise((resolve) => setTimeout(resolve, 800));
      expect(worker.isRunning()).toBe(true);
    } finally {
      await worker.close(true);
      unreachable.disconnect();
      deadEnd.close();
    }
  });
});
