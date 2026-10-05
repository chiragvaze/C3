import { createServer, type Server } from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The Redis connection lifecycle (docs/SCALABILITY.md §Phase 2).
 *
 * These use the real ioredis client. `config/env.ts` reads the environment
 * once, at import, so each case loads a fresh module graph with its own
 * REDIS_URL.
 *
 * A live Redis is exercised separately by `redis.live.test.ts` (opt-in, needs
 * REDIS_TEST_URL) and the Docker scale test.
 */

const original = process.env['REDIS_URL'];

afterEach(() => {
  if (original === undefined) delete process.env['REDIS_URL'];
  else process.env['REDIS_URL'] = original;
  vi.resetModules();
});

async function load(redisUrl: string | undefined) {
  if (redisUrl === undefined) delete process.env['REDIS_URL'];
  else process.env['REDIS_URL'] = redisUrl;
  vi.resetModules();
  return import('./redis.js');
}

/** A TCP port that accepts and immediately closes connections: never a working Redis. */
async function deadEndPort(): Promise<{ port: number; server: Server }> {
  const server = createServer((socket) => socket.destroy());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: (server.address() as AddressInfo).port, server };
}

describe('Redis connection', () => {
  it('is optional: without REDIS_URL nothing connects and the status is "disabled"', async () => {
    const redis = await load(undefined);

    await redis.connectRedis();
    expect(redis.isRedisConfigured()).toBe(false);
    expect(redis.getRedis()).toBeUndefined();
    expect(redis.getRedisStatus()).toBe('disabled');
    await expect(redis.disconnectRedis()).resolves.toBeUndefined();
  });

  it('survives an unreachable Redis at startup: no throw, no crash, status "unavailable"', async () => {
    const { port, server } = await deadEndPort();
    try {
      const redis = await load(`redis://127.0.0.1:${String(port)}`);

      await expect(redis.connectRedis()).resolves.toBeUndefined();
      expect(redis.isRedisConfigured()).toBe(true);
      expect(redis.getRedis()).toBeUndefined();
      expect(redis.getRedisStatus()).toBe('unavailable');

      await redis.disconnectRedis();
    } finally {
      server.close();
    }
  });

  it('never logs the connection URL, which can carry a password', async () => {
    const { port, server } = await deadEndPort();
    const lines: string[] = [];
    const capture = (...args: unknown[]): void => {
      lines.push(args.map(String).join(' '));
    };
    const spies = (['error', 'warn', 'info', 'debug'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(capture),
    );
    const previousLevel = process.env['LOG_LEVEL'];
    process.env['LOG_LEVEL'] = 'debug';
    try {
      const redis = await load(`redis://:s3cret-redis-password@127.0.0.1:${String(port)}`);
      await redis.connectRedis();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await redis.disconnectRedis();

      expect(lines.length).toBeGreaterThan(0);
      expect(lines.join('\n')).not.toContain('s3cret-redis-password');
    } finally {
      process.env['LOG_LEVEL'] = previousLevel;
      spies.forEach((spy) => {
        spy.mockRestore();
      });
      server.close();
    }
  });

  it('rejects a REDIS_URL that is not a redis:// or rediss:// URL', async () => {
    process.env['REDIS_URL'] = 'http://example.com';
    vi.resetModules();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit');
    }) as never);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(import('./env.js')).rejects.toThrow('process.exit');
      expect(error.mock.calls.flat().join(' ')).toContain('REDIS_URL');
    } finally {
      exit.mockRestore();
      error.mockRestore();
    }
  });
});
