import { describe, expect, it, vi } from 'vitest';
import express, { type Express } from 'express';
import request from 'supertest';
import type * as EnvModuleNamespace from '../config/env.js';

type EnvModule = typeof EnvModuleNamespace;

/**
 * Which address rate limiting keys on (docs/SECURITY.md §11,
 * docs/DEPLOYMENT.md §10.1).
 *
 * Production trusts exactly one proxy hop, so `req.ip` — the default
 * rate-limit key — is the address the proxy nearest Express reports, and
 * nothing a client writes into a request can change it. Measured against the
 * live deployment (2026-09-26), that hop is Render's own infrastructure: the
 * key rotates among a few internal addresses, identically for direct and
 * Vercel-proxied callers, and forged `X-Forwarded-For`, `X-Real-IP`,
 * `True-Client-IP` and `Forwarded` values never moved it.
 *
 * That is non-spoofable but not per-client, and no deeper setting was shown to
 * be both (see the docs). These tests pin the non-spoofable half, so the
 * setting cannot drift to `true` or a larger hop count — either of which would
 * let a caller choose their own bucket — without a failing test.
 */

// Only the production flag changes; every other configured value is real.
vi.mock('../config/env.js', async (importOriginal) => {
  const actual = await importOriginal<EnvModule>();
  return { ...actual, isProduction: true };
});

const { createApp } = await import('../app.js');
const { createLimiter } = await import('./rateLimit.js');

/** The trust setting the production app actually applies. */
function productionTrust(): unknown {
  return createApp().get('trust proxy');
}

/** A bare app with the production setting and a route echoing the result. */
function probe(limit?: number): Express {
  const app = express();
  app.set('trust proxy', productionTrust());
  if (limit !== undefined) {
    app.use(createLimiter({ windowMs: 60_000, limit, enforceInTest: true }));
  }
  app.get('/ip', (req, res) => {
    res.json({ ip: req.ip, ips: req.ips });
  });
  return app;
}

/** The address Render's nearest proxy would report; the test plays that proxy. */
const NEAREST_HOP = '10.1.2.3';

describe('production proxy trust', () => {
  it('trusts exactly one hop — never `true`, never more', () => {
    expect(productionTrust()).toBe(1);
  });

  it('uses the entry the nearest proxy appended, ignoring anything a client wrote before it', async () => {
    const response = await request(probe())
      .get('/ip')
      .set('X-Forwarded-For', `198.51.100.7, 203.0.113.9, ${NEAREST_HOP}`)
      .expect(200);

    expect(response.body).toEqual({ ip: NEAREST_HOP, ips: [NEAREST_HOP] });
  });

  it('ignores every other client-supplied address header', async () => {
    const response = await request(probe())
      .get('/ip')
      .set('X-Forwarded-For', NEAREST_HOP)
      .set('X-Real-IP', '198.51.100.1')
      .set('True-Client-IP', '198.51.100.2')
      .set('CF-Connecting-IP', '198.51.100.3')
      .set('Forwarded', 'for=198.51.100.4')
      .expect(200);

    expect(response.body.ip).toBe(NEAREST_HOP);
  });
});

describe('rate-limit keying under forged headers', () => {
  it('keeps one bucket however the forged part of X-Forwarded-For rotates', async () => {
    const app = probe(2);
    const statuses: number[] = [];

    for (const forged of ['198.51.100.10', '198.51.100.11', '198.51.100.12']) {
      const response = await request(app)
        .get('/ip')
        .set('X-Forwarded-For', `${forged}, ${NEAREST_HOP}`);
      statuses.push(response.status);
    }

    expect(statuses).toEqual([200, 200, 429]);
  });

  it('keeps one bucket however other address headers rotate', async () => {
    const app = probe(2);
    const statuses: number[] = [];

    for (const [i, header] of ['X-Real-IP', 'True-Client-IP', 'CF-Connecting-IP'].entries()) {
      const response = await request(app)
        .get('/ip')
        .set('X-Forwarded-For', NEAREST_HOP)
        .set(header, `198.51.100.${20 + i}`);
      statuses.push(response.status);
    }

    expect(statuses).toEqual([200, 200, 429]);
  });

  it('keys on the nearest hop, so a different hop is a different bucket', async () => {
    // What production shows: requests spread across the few addresses of
    // Render's routing layer, each its own bucket shared by every caller.
    const app = probe(1);

    await request(app).get('/ip').set('X-Forwarded-For', NEAREST_HOP).expect(200);
    await request(app).get('/ip').set('X-Forwarded-For', NEAREST_HOP).expect(429);
    await request(app).get('/ip').set('X-Forwarded-For', '10.1.2.4').expect(200);
  });
});
