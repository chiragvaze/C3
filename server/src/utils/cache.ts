import { getRedis } from '../config/redis.js';
import { logger } from './logger.js';

/**
 * Read-through JSON cache over Redis (docs/SCALABILITY.md §Phase 2).
 *
 * Only an optimisation: MongoDB is the source of truth, any entry may vanish
 * at any time, and every failure — Redis absent, unreachable, slow, holding
 * something unparseable — degrades to loading from MongoDB. Nothing here
 * throws because of Redis.
 *
 * Callers own their key design; the rule is that a key must contain every
 * input that shapes the value, and nothing private or per-user may be stored
 * under a shared key.
 */

/** Concurrent misses for one key inside this process share one load. */
const inFlight = new Map<string, Promise<unknown>>();

function warn(action: string, key: string, error: unknown): void {
  logger.debug(
    `Cache ${action} failed for ${key}: ${error instanceof Error ? error.message : String(error)}`,
  );
}

export async function cacheGetJson<T>(key: string): Promise<T | undefined> {
  const redis = getRedis();
  if (!redis) return undefined;

  try {
    const raw = await redis.get(key);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  } catch (error) {
    warn('read', key, error);
    return undefined;
  }
}

export async function cacheSetJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const redis = getRedis();
  if (!redis) return;

  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (error) {
    warn('write', key, error);
  }
}

export async function cacheDelete(...keys: string[]): Promise<void> {
  const redis = getRedis();
  if (!redis || keys.length === 0) return;

  try {
    await redis.del(...keys);
  } catch (error) {
    warn('delete', keys.join(','), error);
  }
}

/**
 * A namespace's current generation, used to build its keys.
 *
 * Invalidating a namespace bumps the generation rather than deleting keys:
 * one O(1) `INCR` instead of a keyspace scan, and race-free — a request that
 * loaded stale data just before the bump writes it under the old generation,
 * which nothing reads any more. Old entries expire through their TTL.
 *
 * `undefined` when Redis cannot answer: the caller skips the cache entirely.
 */
export async function cacheGeneration(key: string): Promise<string | undefined> {
  const redis = getRedis();
  if (!redis) return undefined;

  try {
    return (await redis.get(key)) ?? '0';
  } catch (error) {
    warn('generation read', key, error);
    return undefined;
  }
}

/**
 * Invalidate everything built on a generation.
 *
 * Returns whether the bump reached Redis. If it did not, Redis is unreachable
 * and no cached value is being served either; the worst case is a brief
 * outage that heals before the old generation's entries expire, bounded by
 * their TTL.
 */
export async function bumpCacheGeneration(key: string): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return false;

  try {
    await redis.incr(key);
    return true;
  } catch (error) {
    warn('invalidation', key, error);
    return false;
  }
}

/**
 * Return the cached value for `key`, or load it, store it and return it.
 *
 * Stampede protection is per process: while one load for a key is running,
 * other requests for that key in this process wait for it instead of each
 * querying MongoDB. Across N instances at most N loads run at once, which
 * is bounded and needs no distributed lock.
 *
 * A loader error is passed to every waiter and nothing is cached.
 */
export async function readThrough<T>(
  key: string,
  ttlSeconds: number,
  load: () => Promise<T>,
): Promise<T> {
  const cached = await cacheGetJson<T>(key);
  if (cached !== undefined) return cached;

  const pending = inFlight.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const loading = (async () => {
    const value = await load();
    await cacheSetJson(key, value, ttlSeconds);
    return value;
  })().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, loading);
  return loading;
}
