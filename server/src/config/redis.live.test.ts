import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';
import { Redis } from 'ioredis';
import type * as RedisModuleNs from './redis.js';
import type * as RateLimitNs from '../middleware/rateLimit.js';
import type * as CacheNs from '../utils/cache.js';

/**
 * Against a real Redis server (docs/SCALABILITY.md §Phase 2).
 *
 * Opt-in: runs only when REDIS_TEST_URL is set, e.g.
 *   docker run -d --rm -p 6390:6379 redis:7-alpine
 *   REDIS_TEST_URL=redis://127.0.0.1:6390 npx vitest run src/config/redis.live.test.ts
 * Every key it writes is under the `ccc-test:` prefix, which it deletes.
 */

const url = process.env['REDIS_TEST_URL'];
const PREFIX = 'ccc-test:';

type RedisModule = typeof RedisModuleNs;
type RateLimitModule = typeof RateLimitNs;
type CacheModule = typeof CacheNs;

let redisModule: RedisModule;
let rateLimit: RateLimitModule;
let cache: CacheModule;
let admin: Redis;

async function waitFor(condition: () => boolean, timeoutMs = 5_000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for condition.');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function cleanup(): Promise<void> {
  const keys = await admin.keys(`${PREFIX}*`);
  if (keys.length > 0) await admin.del(...keys);
}

describe.skipIf(url === undefined)('live Redis', () => {
  beforeAll(async () => {
    process.env['REDIS_URL'] = url;
    process.env['REDIS_KEY_PREFIX'] = PREFIX;
    vi.resetModules();
    redisModule = await import('./redis.js');
    rateLimit = await import('../middleware/rateLimit.js');
    cache = await import('../utils/cache.js');
    admin = new Redis(url as string);
    await cleanup();
    await redisModule.connectRedis();
  });

  afterAll(async () => {
    await cleanup();
    await redisModule.disconnectRedis();
    admin.disconnect();
    delete process.env['REDIS_URL'];
    delete process.env['REDIS_KEY_PREFIX'];
    vi.resetModules();
  });

  it('connects and reports "connected"', () => {
    expect(redisModule.getRedisStatus()).toBe('connected');
    expect(redisModule.getRedis()).toBeDefined();
  });

  it('round-trips JSON with a TTL', async () => {
    await cache.cacheSetJson(`${PREFIX}live:value`, { ok: true }, 30);
    expect(await cache.cacheGetJson(`${PREFIX}live:value`)).toEqual({ ok: true });
    const ttl = await admin.ttl(`${PREFIX}live:value`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(30);
  });

  it('shares one ceiling between two separately created limiters (two "instances")', async () => {
    const make = (): Express => {
      const app = express();
      app.use(
        rateLimit.createLimiter({ name: 'live', windowMs: 60_000, limit: 4, enforceInTest: true }),
      );
      app.get('/thing', (_req, res) => {
        res.status(200).json({ success: true, data: {} });
      });
      return app;
    };
    const instances = [make(), make()];

    let admitted = 0;
    for (let i = 0; i < 10; i += 1) {
      const response = await request(instances[i % 2] as Express).get('/thing');
      if (response.status === 200) admitted += 1;
    }

    expect(admitted).toBe(4);
    const keys = await admin.keys(`${PREFIX}rl:live:*`);
    expect(keys).toHaveLength(1);
    const ttl = await admin.pttl(keys[0] as string);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60_000);
  });

  it('reconnects on its own after the server drops the connection', async () => {
    const before = redisModule.getRedis();
    const id = await before?.client('ID');
    await admin.client('KILL', 'ID', String(id));

    await waitFor(() => redisModule.getRedisStatus() === 'unavailable', 2_000).catch(() => {
      // The reconnect can be faster than the poll; either way, it must come back.
    });
    await waitFor(() => redisModule.getRedisStatus() === 'connected');

    await cache.cacheSetJson(`${PREFIX}live:after-reconnect`, 1, 30);
    expect(await cache.cacheGetJson(`${PREFIX}live:after-reconnect`)).toBe(1);
  });
});
