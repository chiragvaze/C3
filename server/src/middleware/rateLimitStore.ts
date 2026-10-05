import { createHash } from 'node:crypto';
import {
  MemoryStore,
  type ClientRateLimitInfo,
  type Options,
  type Store,
} from 'express-rate-limit';
import { getRedis, redisKey } from '../config/redis.js';
import { logger } from '../utils/logger.js';

/**
 * Rate-limit counters shared through Redis, with a safe local fallback
 * (docs/SCALABILITY.md §Phase 2).
 *
 * Redis available: one fixed-window counter per (limiter, client) key, shared
 * by every API instance, so the documented ceiling is the ceiling for the
 * whole deployment no matter how many instances serve it.
 *
 * Redis not configured, unreachable, or a command failing: the request is
 * counted in this process instead, with the ceiling divided across
 * `instanceCount` instances — exactly the Phase 1 behaviour. A limiter never
 * fails *open* (that would switch off login throttling whenever Redis blips)
 * and never fails *closed* (that would turn a cache outage into a sign-in
 * outage); it degrades to per-process counting, which still holds the total
 * at or below the documented limit while `RATE_LIMIT_INSTANCE_COUNT` is right.
 */

/** Fixed window: create the counter with its expiry, add one, read the time left — atomically. */
async function incrementShared(
  key: string,
  windowMs: number,
): Promise<ClientRateLimitInfo | undefined> {
  const redis = getRedis();
  if (!redis) return undefined;

  try {
    const results = await redis
      .multi()
      .set(key, 0, 'PX', windowMs, 'NX')
      .incr(key)
      .pttl(key)
      .exec();
    if (!results) return undefined;

    const [, [hitsError, hits], [ttlError, ttl]] = results as [
      unknown,
      [Error | null, number],
      [Error | null, number],
    ];
    if (hitsError || ttlError || typeof hits !== 'number') return undefined;

    let remainingMs = ttl;
    if (typeof remainingMs !== 'number' || remainingMs < 0) {
      // A counter without an expiry would never reset; restore the window.
      await redis.pexpire(key, windowMs);
      remainingMs = windowMs;
    }

    return { totalHits: hits, resetTime: new Date(Date.now() + remainingMs) };
  } catch {
    return undefined;
  }
}

/**
 * The share of a ceiling one instance enforces while counting on its own.
 * Never below 1, so a tiny limit over many instances still admits a request.
 */
export function perInstanceLimit(limit: number, instanceCount: number): number {
  return Math.max(1, Math.floor(limit / instanceCount));
}

export class SharedRateLimitStore implements Store {
  /** Counters stay off-process whenever Redis is reachable. */
  localKeys = false;
  readonly prefix: string;

  private readonly local = new MemoryStore();
  private windowMs = 60_000;
  private limit = 1;
  private degradedLogged = false;

  constructor(
    private readonly name: string,
    private readonly instanceCount: number,
  ) {
    this.prefix = redisKey('rl', name, '');
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
    this.limit = typeof options.limit === 'number' ? options.limit : this.limit;
    this.local.init(options);
  }

  /**
   * Client keys can be email addresses (`login-account`); hashing keeps them
   * out of Redis in readable form. The limiter's name keeps each of the 19
   * limiters in its own namespace.
   */
  private keyFor(clientKey: string): string {
    const digest = createHash('sha256').update(clientKey).digest('hex').slice(0, 32);
    return `${this.prefix}${digest}`;
  }

  async increment(clientKey: string): Promise<ClientRateLimitInfo> {
    const shared = await incrementShared(this.keyFor(clientKey), this.windowMs);
    if (shared) {
      this.degradedLogged = false;
      return shared;
    }

    if (!this.degradedLogged) {
      this.degradedLogged = true;
      logger.debug(`Rate limit "${this.name}" counting per process (Redis unavailable).`);
    }

    // Report local hits scaled up to the full ceiling, so the limiter's own
    // `totalHits > limit` check fires after this instance's share.
    const local = await this.local.increment(clientKey);
    const share = perInstanceLimit(this.limit, this.instanceCount);
    return {
      totalHits: Math.ceil((local.totalHits * this.limit) / share),
      resetTime: local.resetTime,
    };
  }

  async decrement(clientKey: string): Promise<void> {
    const redis = getRedis();
    if (redis) {
      try {
        const key = this.keyFor(clientKey);
        if ((await redis.exists(key)) === 1) await redis.decr(key);
        return;
      } catch {
        // Fall through to the local counter.
      }
    }
    await this.local.decrement(clientKey);
  }

  async resetKey(clientKey: string): Promise<void> {
    const redis = getRedis();
    if (redis) {
      try {
        await redis.del(this.keyFor(clientKey));
      } catch {
        // The shared counter expires on its own.
      }
    }
    await this.local.resetKey(clientKey);
  }

  shutdown(): void {
    this.local.shutdown();
  }
}
