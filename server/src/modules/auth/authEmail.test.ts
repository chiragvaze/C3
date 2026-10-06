import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import type { Queue } from 'bullmq';
import { buildTestApp, STUDENT_REGISTRATION } from '../../test/helpers.js';
import { FlakyEmailTransport } from '../../test/jobHelpers.js';
import { setEmailTransport } from '../email/email.service.js';
import { setEmailQueueForTests, type AuthEmailJobData } from '../../jobs/queues.js';
import { UserModel } from '../users/user.model.js';
import { AuthTokenModel } from './authToken.model.js';
import { processAuthEmailJob } from './authEmail.service.js';

/**
 * Verification and password-reset emails through the job queue
 * (docs/SCALABILITY.md, Phase 3).
 *
 * The queue is replaced by a recorder here — the Redis-backed queue and worker
 * are exercised end to end in `jobs/queue.live.test.ts` and the Docker test.
 */

const mailbox = new FlakyEmailTransport();
let app: Express;

interface RecordedJob {
  name: string;
  data: AuthEmailJobData;
  opts: unknown;
}
let queued: RecordedJob[] = [];
let queueAvailable = true;

const recorder = {
  add: (name: string, data: AuthEmailJobData, opts: unknown) => {
    if (!queueAvailable) return Promise.reject(new Error('Connection is closed.'));
    queued.push({ name, data, opts });
    return Promise.resolve({ id: String(queued.length) });
  },
} as unknown as Pick<Queue, 'add'>;

beforeAll(async () => {
  setEmailTransport(mailbox);
  app = await buildTestApp();
});

beforeEach(() => {
  mailbox.reset();
  mailbox.failures = 0;
  mailbox.attempts = 0;
  queued = [];
  queueAvailable = true;
  setEmailQueueForTests(recorder);
});

afterEach(() => {
  setEmailQueueForTests(undefined);
});

async function register(overrides: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/auth/register')
    .send({ ...STUDENT_REGISTRATION, ...overrides })
    .expect(201);
}

async function userId(email = STUDENT_REGISTRATION.email): Promise<string> {
  const user = await UserModel.findOne({ email }).exec();
  return user?.id as string;
}

describe('the request path only queues', () => {
  it('registration queues a verification job and sends nothing itself', async () => {
    const response = await register();

    expect(response.body.data.message).toBe('Check your college email to verify your address.');
    expect(queued).toHaveLength(1);
    expect(queued[0]?.name).toBe('auth-email');
    expect(queued[0]?.data).toEqual({ userId: await userId(), kind: 'verification' });

    // No SMTP during the request, and no token issued yet — the worker does both.
    expect(mailbox.attempts).toBe(0);
    expect(await AuthTokenModel.countDocuments().exec()).toBe(0);
  });

  it('a job holds only a user id and a kind: no address, token, password or secret', async () => {
    await register();
    const serialized = JSON.stringify(queued[0]);

    expect(Object.keys(queued[0]?.data ?? {}).sort()).toEqual(['kind', 'userId']);
    expect(serialized).not.toContain(STUDENT_REGISTRATION.email);
    expect(serialized).not.toContain(STUDENT_REGISTRATION.password);
    expect(serialized.toLowerCase()).not.toContain('token');
  });

  it('is deduplicated per kind and user while pending', async () => {
    await register();
    expect(queued[0]?.opts).toEqual({ deduplication: { id: `verification:${await userId()}` } });
  });

  it('password reset queues a job and no longer claims the link "has been sent"', async () => {
    await register();
    await UserModel.updateOne({}, { $set: { emailVerified: true } }).exec();
    queued = [];

    const response = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: STUDENT_REGISTRATION.email })
      .expect(200);

    expect(response.body.data.message).toBe(
      'If an account exists for that address, we will email it a password reset link.',
    );
    expect(queued.map((job) => job.data)).toEqual([
      { userId: await userId(), kind: 'password-reset' },
    ]);
    expect(mailbox.attempts).toBe(0);
  });

  it('an unknown address gets the same response and queues nothing', async () => {
    const response = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@vcet.edu.in' })
      .expect(200);

    expect(response.body.data.message).toBe(
      'If an account exists for that address, we will email it a password reset link.',
    );
    expect(queued).toEqual([]);
  });

  it('falls back to sending inline when the queue cannot be reached, so no email is lost', async () => {
    queueAvailable = false;
    await register();

    expect(queued).toEqual([]);
    expect(mailbox.sent).toHaveLength(1);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);
  });
});

describe('the worker side (processAuthEmailJob)', () => {
  it('issues a token, sends the email, and the link works', async () => {
    await register();

    expect(await processAuthEmailJob({ userId: await userId(), kind: 'verification' })).toEqual({
      status: 'sent',
    });
    expect(mailbox.last.to).toBe(STUDENT_REGISTRATION.email);
    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: mailbox.tokenFromLast() })
      .expect(200);
  });

  it('a retried or duplicate job leaves only the newest link valid — never two', async () => {
    await register();
    const job = { userId: await userId(), kind: 'verification' as const };

    await processAuthEmailJob(job);
    const first = mailbox.tokenFromLast();
    await processAuthEmailJob(job);
    const second = mailbox.tokenFromLast();

    expect(second).not.toBe(first);
    expect(
      await AuthTokenModel.countDocuments({ type: 'EMAIL_VERIFICATION', usedAt: null }).exec(),
    ).toBe(1);
    await request(app).post('/api/auth/verify-email').send({ token: first }).expect(400);
    await request(app).post('/api/auth/verify-email').send({ token: second }).expect(200);
  });

  it('throws on SMTP failure so the queue retries; the next attempt supersedes that token', async () => {
    await register();
    const job = { userId: await userId(), kind: 'password-reset' as const };
    await UserModel.updateOne({}, { $set: { emailVerified: true } }).exec();

    mailbox.failures = 1;
    await expect(processAuthEmailJob(job)).rejects.toThrow('ECONNREFUSED');
    expect(mailbox.sent).toHaveLength(0);

    await expect(processAuthEmailJob(job)).resolves.toEqual({ status: 'sent' });
    expect(
      await AuthTokenModel.countDocuments({ type: 'PASSWORD_RESET', usedAt: null }).exec(),
    ).toBe(1);
    await request(app)
      .post('/api/auth/reset-password')
      .send({ token: mailbox.tokenFromLast(), password: 'AnotherHorse456' })
      .expect(200);
  });

  it('skips a verification email for an address verified in the meantime', async () => {
    await register();
    await UserModel.updateOne({}, { $set: { emailVerified: true } }).exec();

    expect(await processAuthEmailJob({ userId: await userId(), kind: 'verification' })).toEqual({
      status: 'skipped',
      reason: 'not-eligible',
    });
    expect(mailbox.attempts).toBe(0);
  });

  it('skips archived accounts and users that no longer exist', async () => {
    await register();
    const id = await userId();
    await UserModel.updateOne({}, { $set: { accountStatus: 'ARCHIVED' } }).exec();

    expect(await processAuthEmailJob({ userId: id, kind: 'password-reset' })).toEqual({
      status: 'skipped',
      reason: 'not-eligible',
    });
    expect(
      await processAuthEmailJob({ userId: '0123456789abcdef01234567', kind: 'verification' }),
    ).toEqual({ status: 'skipped', reason: 'user-not-found' });
    expect(mailbox.attempts).toBe(0);
  });
});
