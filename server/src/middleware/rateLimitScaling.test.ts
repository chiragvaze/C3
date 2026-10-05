import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { perInstanceLimit } from './rateLimit.js';

/**
 * Rate limits across several API instances (docs/SCALABILITY.md).
 *
 * Counters are per process, so N instances would each allow the full ceiling.
 * `RATE_LIMIT_INSTANCE_COUNT` divides it, which must never make the combined
 * ceiling looser than the documented one.
 */

describe('perInstanceLimit', () => {
  it('leaves the limit untouched for a single instance', () => {
    for (const limit of [5, 10, 20, 30, 60, 120, 600]) {
      expect(perInstanceLimit(limit, 1)).toBe(limit);
    }
  });

  it('never lets the instances together exceed the documented limit', () => {
    // Every ceiling actually configured in rateLimit.ts.
    for (const limit of [5, 10, 20, 30, 60, 120, 600]) {
      for (let instances = 1; instances <= limit; instances += 1) {
        expect(perInstanceLimit(limit, instances) * instances).toBeLessThanOrEqual(limit);
      }
    }
  });

  it('rounds down, and never below one request', () => {
    expect(perInstanceLimit(5, 2)).toBe(2);
    expect(perInstanceLimit(120, 3)).toBe(40);
    expect(perInstanceLimit(5, 8)).toBe(1);
  });
});

describe('createLimiter with RATE_LIMIT_INSTANCE_COUNT', () => {
  const original = process.env['RATE_LIMIT_INSTANCE_COUNT'];

  afterEach(() => {
    if (original === undefined) delete process.env['RATE_LIMIT_INSTANCE_COUNT'];
    else process.env['RATE_LIMIT_INSTANCE_COUNT'] = original;
    vi.resetModules();
  });

  async function limitedApp(instanceCount: string) {
    // `config/env.ts` reads the environment once, at import, so a fresh module
    // graph is needed to observe a different instance count.
    process.env['RATE_LIMIT_INSTANCE_COUNT'] = instanceCount;
    vi.resetModules();
    const { createLimiter } = await import('./rateLimit.js');

    const app = express();
    app.use(
      createLimiter({ name: 'scaling-test', windowMs: 60_000, limit: 4, enforceInTest: true }),
    );
    app.get('/thing', (_req, res) => {
      res.status(200).json({ success: true, data: {} });
    });
    return app;
  }

  async function admittedBefore429(app: express.Express): Promise<number> {
    let admitted = 0;
    for (let i = 0; i < 10; i += 1) {
      const response = await request(app).get('/thing');
      if (response.status === 429) return admitted;
      admitted += 1;
    }
    return admitted;
  }

  it('enforces the full ceiling on a single instance (the default)', async () => {
    expect(await admittedBefore429(await limitedApp('1'))).toBe(4);
  });

  it('enforces half the ceiling per instance when two instances share traffic', async () => {
    const app = await limitedApp('2');
    expect(await admittedBefore429(app)).toBe(2);

    const blocked = await request(app).get('/thing').expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});
