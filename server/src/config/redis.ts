import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

/**
 * The one Redis connection for this process (docs/SCALABILITY.md §Phase 2).
 *
 * Redis is a shared coordination and caching layer, never a source of truth:
 * rate-limit counters and cached public reads live here; everything that
 * matters lives in MongoDB. Accordingly the application never *requires*
 * Redis — it is optional configuration, a failed connection at startup is
 * logged rather than fatal, and every caller falls back when a command fails
 * (rate limits to per-process counters, caches to MongoDB).
 *
 * Commands fail fast instead of queueing while disconnected
 * (`enableOfflineQueue: false`) and give up after `COMMAND_TIMEOUT_MS`, so an
 * unreachable Redis costs a request milliseconds, never a hang. The client
 * keeps reconnecting in the background on its own.
 *
 * The URL may carry a password, so it is never logged; connection errors from
 * the driver name only the host and port.
 */

export type RedisStatus = 'disabled' | 'connected' | 'unavailable';

/** Longest any single command may take before the caller falls back. */
const COMMAND_TIMEOUT_MS = 500;
/** Reconnect backoff ceiling. */
const MAX_RECONNECT_DELAY_MS = 5_000;

let client: Redis | undefined;
/** A client supplied by a test (see `setRedisClientForTests`). */
let injected = false;
let injectedReady = true;
/** Last state that was logged, so a long outage logs once rather than per retry. */
let lastLogged: 'up' | 'down' | undefined;

function logTransition(state: 'up' | 'down', message: string): void {
  if (lastLogged === state) return;
  lastLogged = state;
  if (state === 'up') logger.info(message);
  else logger.warn(message);
}

export function isRedisConfigured(): boolean {
  return env.REDIS_URL !== undefined || injected;
}

/** The client, only while it can actually serve commands. */
export function getRedis(): Redis | undefined {
  if (!client) return undefined;
  return (injected && injectedReady) || client.status === 'ready' ? client : undefined;
}

/**
 * The client whatever its current state, for objects that bind to a
 * connection once and outlive outages (the BullMQ producers in
 * `jobs/queues.ts`). Callers still check `getRedis()` before each use.
 */
export function getRedisConnection(): Redis | undefined {
  return client;
}

export function getRedisStatus(): RedisStatus {
  if (!isRedisConfigured()) return 'disabled';
  return getRedis() ? 'connected' : 'unavailable';
}

/** Every key the application writes goes through here. */
export function redisKey(...parts: string[]): string {
  return `${env.REDIS_KEY_PREFIX}${parts.join(':')}`;
}

/**
 * Open the connection, if Redis is configured.
 *
 * Resolves whether or not the first attempt succeeds: an unreachable Redis
 * leaves the process running in its degraded mode, and the client keeps
 * retrying in the background.
 */
export async function connectRedis(): Promise<void> {
  if (client || env.REDIS_URL === undefined) {
    if (!client) {
      logger.info('Redis not configured: per-process rate limits, no response cache.');
    }
    return;
  }

  const redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: env.REDIS_CONNECT_TIMEOUT_MS,
    commandTimeout: COMMAND_TIMEOUT_MS,
    maxRetriesPerRequest: 1,
    retryStrategy: (attempt) => Math.min(attempt * 200, MAX_RECONNECT_DELAY_MS),
  });

  // Without an 'error' listener the driver's errors would be unhandled and
  // take the process down. They are expected while Redis is away.
  redis.on('error', (error: Error) => {
    logTransition('down', `Redis unavailable (${error.message}); running degraded.`);
  });
  redis.on('ready', () => {
    logTransition('up', 'Redis connected.');
  });
  redis.on('close', () => {
    if (lastLogged === 'up') logTransition('down', 'Redis connection closed; running degraded.');
  });

  client = redis;

  try {
    await redis.connect();
  } catch {
    // Already logged by the 'error' listener; reconnection continues.
  }
}

/** Close the connection during shutdown. Never throws. */
export async function disconnectRedis(): Promise<void> {
  const redis = client;
  client = undefined;
  if (!redis || injected) {
    injected = false;
    return;
  }

  try {
    if (redis.status === 'ready') {
      await redis.quit();
    } else {
      redis.disconnect();
    }
    logger.info('Redis connection closed.');
  } catch {
    redis.disconnect();
  }
}

/**
 * Test seam: use an in-memory client (ioredis-mock), or `undefined` to clear.
 *
 * `treatAsReady: false` injects a real client whose own connection state
 * decides availability — for testing a configured but unreachable Redis.
 */
export function setRedisClientForTests(testClient: Redis | undefined, treatAsReady = true): void {
  client = testClient;
  injected = testClient !== undefined;
  injectedReady = treatAsReady;
  lastLogged = undefined;
}
