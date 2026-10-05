import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import RedisMock from 'ioredis-mock';
import type { Redis } from 'ioredis';
import { setRedisClientForTests } from '../config/redis.js';
import {
  bumpCacheGeneration,
  cacheDelete,
  cacheGeneration,
  cacheGetJson,
  cacheSetJson,
  readThrough,
} from './cache.js';

/** The read-through cache primitives (docs/SCALABILITY.md §Phase 2). */

let redis: Redis;

beforeEach(() => {
  redis = new RedisMock() as unknown as Redis;
  setRedisClientForTests(redis);
});

afterEach(async () => {
  await redis.flushall();
  setRedisClientForTests(undefined);
});

function brokenRedis(): Redis {
  const fail = (): Promise<never> => Promise.reject(new Error('Connection is closed.'));
  return { get: fail, set: fail, del: fail, incr: fail } as unknown as Redis;
}

describe('get / set / delete', () => {
  it('round-trips JSON with a TTL', async () => {
    await cacheSetJson('ccc:test:value', { a: 1, list: ['x'] }, 30);

    expect(await cacheGetJson('ccc:test:value')).toEqual({ a: 1, list: ['x'] });
    const ttl = await redis.ttl('ccc:test:value');
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(30);

    await cacheDelete('ccc:test:value');
    expect(await cacheGetJson('ccc:test:value')).toBeUndefined();
  });

  it('treats unparseable data as a miss rather than an error', async () => {
    await redis.set('ccc:test:garbage', '{not json');
    expect(await cacheGetJson('ccc:test:garbage')).toBeUndefined();
  });

  it('is a silent no-op without Redis, and when Redis fails', async () => {
    for (const client of [undefined, brokenRedis()]) {
      setRedisClientForTests(client);
      await expect(cacheSetJson('k', 1, 10)).resolves.toBeUndefined();
      await expect(cacheGetJson('k')).resolves.toBeUndefined();
      await expect(cacheDelete('k')).resolves.toBeUndefined();
      await expect(cacheGeneration('g')).resolves.toBeUndefined();
      await expect(bumpCacheGeneration('g')).resolves.toBe(false);
    }
  });
});

describe('readThrough', () => {
  it('loads on a miss, stores the result, and serves the next call from Redis', async () => {
    let loads = 0;
    const load = (): Promise<{ n: number }> => {
      loads += 1;
      return Promise.resolve({ n: loads });
    };

    expect(await readThrough('ccc:test:rt', 30, load)).toEqual({ n: 1 });
    expect(await readThrough('ccc:test:rt', 30, load)).toEqual({ n: 1 });
    expect(loads).toBe(1);
    expect(JSON.parse((await redis.get('ccc:test:rt')) ?? 'null')).toEqual({ n: 1 });
  });

  it('reloads once the entry expires', async () => {
    let loads = 0;
    const load = (): Promise<number> => Promise.resolve((loads += 1));

    await readThrough('ccc:test:ttl', 30, load);
    await redis.pexpire('ccc:test:ttl', 20);
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(await readThrough('ccc:test:ttl', 30, load)).toBe(2);
  });

  it('coalesces concurrent misses for one key into a single load (stampede protection)', async () => {
    let loads = 0;
    const load = async (): Promise<string> => {
      loads += 1;
      await new Promise((resolve) => setTimeout(resolve, 30));
      return 'value';
    };

    const results = await Promise.all(
      Array.from({ length: 25 }, () => readThrough('ccc:test:herd', 30, load)),
    );

    expect(results.every((value) => value === 'value')).toBe(true);
    expect(loads).toBe(1);
  });

  it('passes a loader error to every waiter and caches nothing', async () => {
    const failing = (): Promise<never> => Promise.reject(new Error('mongo down'));

    await expect(readThrough('ccc:test:err', 30, failing)).rejects.toThrow('mongo down');
    expect(await redis.exists('ccc:test:err')).toBe(0);
    // Not stuck: the next call loads again.
    expect(await readThrough('ccc:test:err', 30, () => Promise.resolve('ok'))).toBe('ok');
  });

  it('falls back to the loader on every call when Redis fails', async () => {
    setRedisClientForTests(brokenRedis());
    let loads = 0;
    const load = (): Promise<number> => Promise.resolve((loads += 1));

    expect(await readThrough('k', 30, load)).toBe(1);
    expect(await readThrough('k', 30, load)).toBe(2);
  });
});

describe('generations', () => {
  it('starts at 0 and moves on every bump', async () => {
    expect(await cacheGeneration('ccc:test:gen')).toBe('0');
    expect(await bumpCacheGeneration('ccc:test:gen')).toBe(true);
    expect(await cacheGeneration('ccc:test:gen')).toBe('1');
  });
});
