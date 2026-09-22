import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import express, { type Express } from 'express';
import { buildTestApp } from '../test/helpers.js';
import { createLimiter, loginAccountKey } from './rateLimit.js';

/**
 * Transport-level security: headers, CORS, CSRF/origin, parsing and rate
 * limiting (docs/SECURITY.md §11–§14, Phase 13).
 *
 * These are the controls that sit in front of every route, so they are tested
 * once here rather than repeated in each module's suite.
 *
 * `CLIENT_URL` is `http://localhost:5173` in the test bootstrap; `EVIL` is a
 * different origin on a different site, and `SIBLING` is a different origin on
 * the *same* site — the case `SameSite=Lax` cookies cannot see.
 */

const CLIENT = 'http://localhost:5173';
const EVIL = 'https://evil.example.com';
const SIBLING = 'http://attacker.localhost:5173';

let app: Express;

beforeAll(async () => {
  app = await buildTestApp();
});

describe('security headers', () => {
  it('sends a JSON-API content security policy that permits nothing', async () => {
    const response = await request(app).get('/api/health').expect(200);
    const csp = response.headers['content-security-policy'];

    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'none'");
  });

  it('sends the remaining documented headers', async () => {
    const response = await request(app).get('/api/health').expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(response.headers['permissions-policy']).toContain('geolocation=()');
    expect(response.headers['permissions-policy']).toContain('camera=()');
  });

  it('does not advertise the framework', async () => {
    const response = await request(app).get('/api/health').expect(200);
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('omits HSTS outside production, where it would pin a development origin', async () => {
    const response = await request(app).get('/api/health').expect(200);
    expect(response.headers['strict-transport-security']).toBeUndefined();
  });

  it('marks API responses no-store so a shared cache cannot serve one reader another', async () => {
    const response = await request(app).get('/api/articles').expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
  });
});

describe('CORS', () => {
  it('allows the configured client origin with credentials', async () => {
    const response = await request(app).get('/api/health').set('Origin', CLIENT).expect(200);

    expect(response.headers['access-control-allow-origin']).toBe(CLIENT);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('never returns a wildcard origin', async () => {
    const response = await request(app).get('/api/health').set('Origin', CLIENT).expect(200);
    expect(response.headers['access-control-allow-origin']).not.toBe('*');
  });

  it('withholds the allow-origin header from an unlisted origin', async () => {
    const response = await request(app).get('/api/health').set('Origin', EVIL).expect(200);

    // The browser is what blocks the read; the server's job is to refuse to
    // name the attacker's origin as permitted.
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers a preflight from the client with the documented methods and headers', async () => {
    const response = await request(app)
      .options('/api/auth/login')
      .set('Origin', CLIENT)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(response.status).toBeLessThan(300);
    expect(response.headers['access-control-allow-origin']).toBe(CLIENT);
    expect(response.headers['access-control-allow-methods']).toContain('POST');
    expect(response.headers['access-control-allow-headers']).toContain('Content-Type');
  });

  it('refuses to authorise a preflight from an unlisted origin', async () => {
    const response = await request(app)
      .options('/api/auth/login')
      .set('Origin', EVIL)
      .set('Access-Control-Request-Method', 'POST');

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  });
});

describe('CSRF / origin protection', () => {
  it('rejects a state-changing request from a foreign origin', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', EVIL)
      .send({ email: 'asha.patil@vcet.edu.in', password: 'CorrectHorse123' })
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects a same-site sibling origin, which SameSite cookies would allow', async () => {
    await request(app).post('/api/auth/login').set('Origin', SIBLING).send({}).expect(403);
  });

  it('rejects a literal null origin, as sent by a sandboxed iframe', async () => {
    await request(app).post('/api/auth/login').set('Origin', 'null').send({}).expect(403);
  });

  it('does not let a Referer header rescue a rejected Origin', async () => {
    await request(app)
      .post('/api/auth/login')
      .set('Origin', 'null')
      .set('Referer', `${CLIENT}/login`)
      .send({})
      .expect(403);
  });

  it('rejects a cross-site Sec-Fetch-Site when no Origin is sent', async () => {
    await request(app)
      .post('/api/auth/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({})
      .expect(403);

    await request(app)
      .post('/api/auth/login')
      .set('Sec-Fetch-Site', 'same-site')
      .send({})
      .expect(403);
  });

  /**
   * The client and the API are different origins on the same site by design —
   * different ports in development, `app.`/`api.` in production — so the
   * browser labels every legitimate request `Sec-Fetch-Site: same-site`.
   * Treating that label as hostile locks the application out of its own API,
   * which is exactly what happened the first time this middleware was written.
   */
  it('allows the client despite the same-site label the browser attaches to it', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT)
      .set('Sec-Fetch-Site', 'same-site')
      .set('Sec-Fetch-Mode', 'cors')
      .send({});

    expect(response.status).toBe(400);
  });

  it('still rejects a sibling origin carrying the same same-site label', async () => {
    await request(app)
      .post('/api/auth/login')
      .set('Origin', SIBLING)
      .set('Sec-Fetch-Site', 'same-site')
      .send({})
      .expect(403);
  });

  it('applies to every state-changing method, not only POST', async () => {
    await request(app).patch('/api/me/profile').set('Origin', EVIL).send({}).expect(403);
    await request(app).delete('/api/articles/abc').set('Origin', EVIL).expect(403);
  });

  it('allows the configured client origin through to normal handling', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT)
      .set('Sec-Fetch-Site', 'same-origin')
      .send({});

    // Reaches validation rather than the origin guard.
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('leaves safe reads alone, whatever origin they claim', async () => {
    await request(app).get('/api/articles').set('Origin', EVIL).expect(200);
    await request(app).get('/api/health').set('Sec-Fetch-Site', 'cross-site').expect(200);
  });
});

describe('request parsing', () => {
  it('parses query strings flatly, so a bracketed operator stays a literal key', async () => {
    // With the `extended` parser this would arrive as `{ limit: { $gt: 1 } }`.
    // Flat parsing makes it an unknown key, which the strict schema rejects.
    const response = await request(app).get('/api/explore?limit[$gt]=1').expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a repeated parameter rather than silently taking one value', async () => {
    // Rejected as a malformed search rather than quietly collapsed to one of
    // the two values, which is how parameter pollution usually slips through.
    const response = await request(app).get('/api/explore?q=first&q=second').expect(400);
    expect(response.body.error.code).toBe('SEARCH_QUERY_INVALID');
  });

  it('accepts no form-encoded body, so a cross-site form post carries nothing', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT)
      .type('form')
      .send('email=asha.patil@vcet.edu.in&password=CorrectHorse123');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  /**
   * Upload validation (docs/SECURITY.md §10) has no surface to protect yet:
   * image upload is Phase 3 scope that was deferred, so no route accepts a
   * file and no multipart parser is mounted. What is testable today is the
   * boundary that keeps it that way — a file body reaches nothing.
   */
  it('accepts no multipart body anywhere, so no file reaches the application', async () => {
    const response = await request(app)
      .post('/api/articles')
      .set('Origin', CLIENT)
      .attach('file', Buffer.from('<?php system($_GET["c"]); ?>'), 'avatar.php.jpg');

    // Rejected as unauthenticated before any parsing; with a session it would
    // reach a JSON-only schema and fail validation. Either way the bytes are
    // never read, stored or given a filename.
    expect(response.status).toBe(401);
  });

  it('refuses an oversized body', async () => {
    await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT)
      .send({ email: 'a@vcet.edu.in', password: 'x'.repeat(2 * 1024 * 1024) })
      .expect(413);
  });

  it('reports malformed JSON without leaking internal detail', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', CLIENT)
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(response.body)).not.toContain('at JSON.parse');
  });
});

describe('rate limiting', () => {
  /**
   * The application's limiters are relaxed under NODE_ENV=test so the suite is
   * not throttled, which would otherwise leave the mechanism itself untested.
   * This mounts a real limiter with `enforceInTest` and checks what a caller
   * actually receives when a ceiling is reached.
   */
  function limitedApp(): Express {
    const limited = express();
    limited.use(createLimiter({ windowMs: 60_000, limit: 2, enforceInTest: true }));
    limited.get('/thing', (_req, res) => {
      res.status(200).json({ success: true, data: {} });
    });
    return limited;
  }

  it('returns 429 with the documented error envelope once the ceiling is passed', async () => {
    const limited = limitedApp();

    await request(limited).get('/thing').expect(200);
    await request(limited).get('/thing').expect(200);

    const blocked = await request(limited).get('/thing').expect(429);

    expect(blocked.body).toEqual({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many attempts. Please wait a few minutes and try again.',
      },
    });
  });

  describe('login attempts are counted per account, not only per address', () => {
    function attempt(email: unknown, ip: string) {
      return loginAccountKey({ body: { email }, ip } as never);
    }

    it('counts the same address against one bucket however many callers try it', () => {
      // The attack a per-IP ceiling cannot see: one account, many source
      // addresses. All three land in the same bucket.
      const first = attempt('victim@vcet.edu.in', '203.0.113.1');
      const second = attempt('VICTIM@vcet.edu.in ', '198.51.100.7');
      const third = attempt('victim@vcet.edu.in', '192.0.2.44');

      expect(second).toBe(first);
      expect(third).toBe(first);
    });

    it('keeps different accounts in different buckets', () => {
      expect(attempt('one@vcet.edu.in', '203.0.113.1')).not.toBe(
        attempt('two@vcet.edu.in', '203.0.113.1'),
      );
    });

    it('falls back to the caller address when no address is readable', () => {
      expect(attempt(undefined, '203.0.113.1')).not.toContain('account:');
      expect(attempt({ $ne: null }, '203.0.113.1')).not.toContain('account:');
      expect(attempt(undefined, '203.0.113.1')).not.toBe(attempt(undefined, '203.0.113.2'));
    });
  });

  it('advertises the limit in the standard header rather than failing silently', async () => {
    const response = await request(limitedApp()).get('/thing').expect(200);

    // draft-7: one combined `RateLimit` header, and none of the legacy
    // `X-RateLimit-*` set.
    expect(response.headers['ratelimit']).toContain('limit=2');
    expect(response.headers['x-ratelimit-limit']).toBeUndefined();
  });
});

describe('error responses', () => {
  it('returns the documented envelope for an unknown route', async () => {
    const response = await request(app).get('/api/not-a-real-endpoint').expect(404);

    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error).not.toHaveProperty('stack');
  });

  it('never includes a stack trace or a database detail', async () => {
    const response = await request(app).get('/api/articles/this-slug-does-not-exist').expect(404);
    const serialised = JSON.stringify(response.body);

    expect(serialised).not.toContain('at ');
    expect(serialised).not.toContain('mongodb');
    expect(serialised).not.toContain('Mongoose');
  });
});
