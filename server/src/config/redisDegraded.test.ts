import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { Redis } from 'ioredis';
import { buildTestApp } from '../test/helpers.js';
import { setRedisClientForTests } from './redis.js';
import { createLimiter } from '../middleware/rateLimit.js';
import express from 'express';

/**
 * A configured Redis that cannot be reached (docs/SCALABILITY.md §Phase 2).
 *
 * Uses a real ioredis client pointed at a port that drops every connection,
 * with the same fail-fast options the application uses, so this is the
 * genuine "Redis is down" path rather than a stub.
 */

let deadEnd: Server;
let client: Redis;
let app: Express;

beforeAll(async () => {
  deadEnd = createServer((socket) => socket.destroy());
  await new Promise<void>((resolve) => deadEnd.listen(0, '127.0.0.1', resolve));
  const { port } = deadEnd.address() as AddressInfo;

  client = new Redis({
    host: '127.0.0.1',
    port,
    lazyConnect: true,
    enableOfflineQueue: false,
    commandTimeout: 500,
    maxRetriesPerRequest: 1,
    retryStrategy: () => 200,
  });
  client.on('error', () => undefined);
  await client.connect().catch(() => undefined);

  // Configured, but the client's own state says it is not ready.
  setRedisClientForTests(client, false);
  app = await buildTestApp();
});

afterAll(() => {
  setRedisClientForTests(undefined);
  client.disconnect();
  deadEnd.close();
});

describe('Redis configured but unreachable', () => {
  it('stays ready, and says Redis is unavailable', async () => {
    const response = await request(app).get('/ready').expect(200);
    expect(response.body.data).toEqual({
      status: 'ready',
      database: 'connected',
      redis: 'unavailable',
    });
  });

  it('serves the cached endpoints from MongoDB, quickly', async () => {
    const started = Date.now();
    for (const path of ['/api/categories', '/api/trending', '/api/featured', '/api/explore']) {
      await request(app).get(path).expect(200);
    }
    // Fail-fast: no request waited on a connection that was never coming.
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('keeps rate limiting in this process instead of failing open', async () => {
    const limited = express();
    limited.use(
      createLimiter({ name: 'degraded', windowMs: 60_000, limit: 2, enforceInTest: true }),
    );
    limited.get('/thing', (_req, res) => {
      res.status(200).json({ success: true, data: {} });
    });

    await request(limited).get('/thing').expect(200);
    await request(limited).get('/thing').expect(200);
    await request(limited).get('/thing').expect(429);
  });
});
