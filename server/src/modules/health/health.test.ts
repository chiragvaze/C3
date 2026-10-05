import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import type { Express } from 'express';
import { buildTestApp } from '../../test/helpers.js';
import { markShuttingDown, resetReadinessState } from './health.service.js';

/**
 * Health, liveness and readiness probes (docs/SCALABILITY.md).
 *
 * The distinction matters once a load balancer sits in front of several
 * instances: liveness answers "restart me?", readiness answers "send me
 * traffic?", and the original /api/health keeps its existing contract.
 */

let app: Express;

beforeAll(async () => {
  app = await buildTestApp();
});

afterEach(() => {
  resetReadinessState();
});

describe('existing health endpoint', () => {
  it('keeps its documented shape on /api/health and /health', async () => {
    for (const path of ['/api/health', '/health']) {
      const response = await request(app).get(path).expect(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        status: 'ok',
        environment: 'test',
        database: 'connected',
      });
    }
  });
});

describe('liveness', () => {
  it('answers 200 without consulting any dependency', async () => {
    for (const path of ['/api/health/live', '/health/live']) {
      const response = await request(app).get(path).expect(200);
      expect(response.body).toEqual({
        success: true,
        data: { status: 'ok', uptimeSeconds: expect.any(Number) as number },
      });
    }
  });

  it('stays 200 while the instance drains — restarting would not help', async () => {
    markShuttingDown();
    await request(app).get('/health/live').expect(200);
  });
});

describe('readiness', () => {
  it('is ready on every path when MongoDB answers', async () => {
    for (const path of ['/ready', '/health/ready', '/api/health/ready']) {
      const response = await request(app).get(path).expect(200);
      expect(response.body).toEqual({
        success: true,
        data: { status: 'ready', database: 'connected', redis: 'disabled' },
      });
    }
  });

  it('is 503 once a shutdown has begun, so the balancer stops routing here', async () => {
    markShuttingDown();

    const response = await request(app).get('/ready').expect(503);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'This instance is shutting down.',
        fields: { reason: 'shutting_down', database: 'connected', redis: 'disabled' },
      },
    });
  });

  it('is 503 while MongoDB is unreachable, even right after a successful check', async () => {
    // Prime the short-lived ping cache with a success first: a disconnected
    // driver must not be masked by it.
    await request(app).get('/ready').expect(200);

    const uri = process.env['MONGODB_URI'] as string;
    await mongoose.disconnect();
    try {
      const response = await request(app).get('/ready').expect(503);
      expect(response.body.error).toMatchObject({
        code: 'SERVICE_UNAVAILABLE',
        fields: { reason: 'database_unavailable', database: 'disconnected' },
      });

      // The existing endpoint already reported this; unchanged.
      await request(app).get('/api/health').expect(503);
    } finally {
      await mongoose.connect(uri);
    }

    await request(app).get('/ready').expect(200);
  });
});

describe('request ids', () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  it('assigns a fresh id to every response, including errors', async () => {
    const first = await request(app).get('/api/health').expect(200);
    const second = await request(app).get('/api/no-such-route').expect(404);

    expect(first.headers['x-request-id']).toMatch(UUID);
    expect(second.headers['x-request-id']).toMatch(UUID);
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id']);
  });

  it('reuses a well-formed id from the proxy in front, so both logs share it', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('X-Request-Id', 'lb-7f3a9c21-0001')
      .expect(200);

    expect(response.headers['x-request-id']).toBe('lb-7f3a9c21-0001');
  });

  it('replaces an id that could forge a log line', async () => {
    for (const hostile of [
      'short',
      'has spaces in it',
      'x'.repeat(129),
      'ok-id-1234\tlevel=error',
    ]) {
      const response = await request(app)
        .get('/api/health')
        .set('X-Request-Id', hostile)
        .expect(200);
      expect(response.headers['x-request-id']).toMatch(UUID);
    }
  });
});
