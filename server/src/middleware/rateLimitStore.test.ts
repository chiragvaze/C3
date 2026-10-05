import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';
import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';
import { setRedisClientForTests } from '../config/redis.js';
import { createLimiter } from './rateLimit.js';

/**
 * Shared rate limiting through Redis (docs/SCALABILITY.md §Phase 2).
 *
 * Each "instance" below is a limiter created separately under the same name —
 * its own store and its own process-local fallback, exactly like a second API
 * process — and all of them talk to one (in-memory) Redis. If the counters
 * were not shared, the totals in these tests would multiply.
 */

let redis: Redis;

beforeEach(() => {
  redis = new RedisMock() as unknown as Redis;
  setRedisClientForTests(redis);
});

afterEach(async () => {
  await redis.flushall();
  setRedisClientForTests(undefined);
  vi.useRealTimers();
});

function instance(name: string, limit: number, windowMs = 60_000): Express {
  const app = express();
  app.use(createLimiter({ name, windowMs, limit, enforceInTest: true }));
  app.get('/thing', (_req, res) => {
    res.status(200).json({ success: true, data: {} });
  });
  return app;
}

/** Send `count` requests, round-robin across the instances; return how many were admitted. */
async function admitted(instances: Express[], count: number): Promise<number> {
  let ok = 0;
  for (let i = 0; i < count; i += 1) {
    const app = instances[i % instances.length] as Express;
    const response = await request(app).get('/thing');
    if (response.status === 200) ok += 1;
    else expect(response.status).toBe(429);
  }
  return ok;
}

describe('shared counters', () => {
  it('enforces the documented ceiling on a single instance', async () => {
    expect(await admitted([instance('single', 4)], 10)).toBe(4);
  });

  it('shares one ceiling between two instances: the same client gets 4 in total, not 4 each', async () => {
    const a = instance('pair', 4);
    const b = instance('pair', 4);

    expect(await admitted([a, b], 10)).toBe(4);

    // Both instances now see the client as over the limit.
    await request(a).get('/thing').expect(429);
    await request(b).get('/thing').expect(429);
  });

  it('does not multiply as replicas are added', async () => {
    const replicas = [instance('many', 6), instance('many', 6), instance('many', 6)];
    expect(await admitted(replicas, 20)).toBe(6);
  });

  it('a limit used up on instance A is already used up on instance B', async () => {
    const a = instance('handoff', 3);
    const b = instance('handoff', 3);

    expect(await admitted([a], 3)).toBe(3);
    await request(b).get('/thing').expect(429);
  });

  it('keeps every limiter in its own namespace', async () => {
    const login = instance('login-test', 2);
    const search = instance('search-test', 2);

    expect(await admitted([login], 5)).toBe(2);
    // Exhausting one limiter leaves the other untouched for the same client.
    expect(await admitted([search], 5)).toBe(2);

    const keys = await redis.keys('*');
    expect(keys.some((key) => key.startsWith('ccc:rl:login-test:'))).toBe(true);
    expect(keys.some((key) => key.startsWith('ccc:rl:search-test:'))).toBe(true);
  });

  it('stores client keys hashed, so an email address never appears in Redis', async () => {
    const app = express();
    app.use(express.json());
    app.use(
      createLimiter({
        name: 'account-test',
        windowMs: 60_000,
        limit: 5,
        enforceInTest: true,
        keyFn: (req) => `account:${(req.body as { email: string }).email}`,
      }),
    );
    app.post('/login', (_req, res) => {
      res.status(200).json({ success: true, data: {} });
    });

    await request(app).post('/login').send({ email: 'asha.patil@vcet.edu.in' }).expect(200);

    const keys = await redis.keys('*');
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^ccc:rl:account-test:[0-9a-f]{32}$/);
    expect(keys.join(' ')).not.toContain('asha');
  });

  it('keeps the existing 429 envelope and Retry-After / RateLimit headers', async () => {
    const app = instance('headers', 1);
    await request(app).get('/thing').expect(200);

    const blocked = await request(app).get('/thing').expect(429);
    expect(blocked.body).toEqual({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many attempts. Please wait a few minutes and try again.',
      },
    });
    const retryAfter = Number(blocked.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(blocked.headers['ratelimit-policy']).toContain('1;w=60');
  });

  it('starts a fresh window once the shared counter expires', async () => {
    const app = instance('window', 1, 200);
    await request(app).get('/thing').expect(200);
    await request(app).get('/thing').expect(429);

    await new Promise((resolve) => setTimeout(resolve, 260));
    await request(app).get('/thing').expect(200);
  });

  it('ignores RATE_LIMIT_INSTANCE_COUNT while Redis is available', async () => {
    const original = process.env['RATE_LIMIT_INSTANCE_COUNT'];
    process.env['RATE_LIMIT_INSTANCE_COUNT'] = '2';
    vi.resetModules();
    try {
      const freshRedis = await import('../config/redis.js');
      const { createLimiter: freshCreateLimiter } = await import('./rateLimit.js');
      freshRedis.setRedisClientForTests(redis);

      const make = (): Express => {
        const app = express();
        app.use(
          freshCreateLimiter({
            name: 'no-division',
            windowMs: 60_000,
            limit: 4,
            enforceInTest: true,
          }),
        );
        app.get('/thing', (_req, res) => {
          res.status(200).json({ success: true, data: {} });
        });
        return app;
      };

      // Shared counter: the whole deployment gets 4, not 2 per instance.
      expect(await admitted([make(), make()], 10)).toBe(4);
      freshRedis.setRedisClientForTests(undefined);
    } finally {
      if (original === undefined) delete process.env['RATE_LIMIT_INSTANCE_COUNT'];
      else process.env['RATE_LIMIT_INSTANCE_COUNT'] = original;
      vi.resetModules();
    }
  });
});

describe('when Redis fails', () => {
  /** A client whose every command fails, as during an outage. */
  function brokenRedis(): Redis {
    const fail = (): Promise<never> => Promise.reject(new Error('Connection is closed.'));
    const chain = {
      set: () => chain,
      incr: () => chain,
      pttl: () => chain,
      exec: fail,
    };
    return {
      multi: () => chain,
      get: fail,
      set: fail,
      del: fail,
      incr: fail,
      exists: fail,
      pexpire: fail,
    } as unknown as Redis;
  }

  it('never fails open and never errors: it keeps limiting in this process', async () => {
    setRedisClientForTests(brokenRedis());
    const app = instance('outage', 3);

    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) statuses.push((await request(app).get('/thing')).status);

    expect(statuses).toEqual([200, 200, 200, 429, 429, 429]);
  });

  it('divides the ceiling by RATE_LIMIT_INSTANCE_COUNT while it counts locally (Phase 1 behaviour)', async () => {
    const original = process.env['RATE_LIMIT_INSTANCE_COUNT'];
    process.env['RATE_LIMIT_INSTANCE_COUNT'] = '2';
    vi.resetModules();
    try {
      const freshRedis = await import('../config/redis.js');
      const { createLimiter: freshCreateLimiter } = await import('./rateLimit.js');
      freshRedis.setRedisClientForTests(brokenRedis());

      const make = (): Express => {
        const app = express();
        app.use(
          freshCreateLimiter({
            name: 'outage-split',
            windowMs: 60_000,
            limit: 4,
            enforceInTest: true,
          }),
        );
        app.get('/thing', (_req, res) => {
          res.status(200).json({ success: true, data: {} });
        });
        return app;
      };

      const a = make();
      const b = make();
      // 2 per instance, 4 in total: never more than the documented ceiling.
      expect(await admitted([a], 5)).toBe(2);
      expect(await admitted([b], 5)).toBe(2);
      freshRedis.setRedisClientForTests(undefined);
    } finally {
      if (original === undefined) delete process.env['RATE_LIMIT_INSTANCE_COUNT'];
      else process.env['RATE_LIMIT_INSTANCE_COUNT'] = original;
      vi.resetModules();
    }
  });

  it('returns to shared counting once Redis is back', async () => {
    setRedisClientForTests(brokenRedis());
    const a = instance('recovery', 2);
    const b = instance('recovery', 2);
    await request(a).get('/thing').expect(200);

    setRedisClientForTests(redis);
    // Shared again: A and B together get the ceiling of 2.
    expect(await admitted([a, b], 6)).toBe(2);
  });
});
