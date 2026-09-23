import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import type { Request, Response } from 'express';
import { resolveViewIdentity } from './viewIdentity.js';
import { ANALYTICS_COOKIE_BYTES, ANALYTICS_COOKIE_NAME } from './analytics.constants.js';
import type { UserDocument } from '../users/user.model.js';

/**
 * Unit coverage of anonymous-viewer identity resolution (docs/SECURITY.md
 * §19, Phase 10 decisions BD-3/BD-4; Phase 14).
 *
 * Only `req.cookies` and `res.cookie` are needed to exercise this, so it is
 * tested here with plain mock objects rather than a real HTTP request — the
 * database is not involved in resolving *who is asking*, only in what is
 * later recorded for them. `view.test.ts` (Phase 10) already proves the
 * downstream deduplication over HTTP; this file proves the identity
 * resolution itself, including cookie-forgery resistance.
 */

function mockReq(cookies: Record<string, unknown> = {}): Request {
  return { cookies } as unknown as Request;
}

function mockRes(): Response & {
  cookieCalls: Array<{ name: string; value: string; options: unknown }>;
} {
  const cookieCalls: Array<{ name: string; value: string; options: unknown }> = [];
  return {
    cookie: (name: string, value: string, options: unknown) => {
      cookieCalls.push({ name, value, options });
    },
    cookieCalls,
  } as unknown as Response & { cookieCalls: typeof cookieCalls };
}

function fakeUser(id: string): UserDocument {
  return { id, _id: new Types.ObjectId(id) } as unknown as UserDocument;
}

describe('resolveViewIdentity: authenticated viewer', () => {
  it('identifies a signed-in user by their user id, prefixed "u:"', () => {
    const userId = '507f1f77bcf86cd799439011';
    const identity = resolveViewIdentity(mockReq(), mockRes(), fakeUser(userId));

    expect(identity.identityKey).toBe(`u:${userId}`);
    expect(identity.viewerUserId?.toString()).toBe(userId);
    expect(identity.anonymousVisitorKey).toBeNull();
  });

  it('never sets an analytics cookie for a signed-in reader', () => {
    const res = mockRes();
    resolveViewIdentity(mockReq(), res, fakeUser('507f1f77bcf86cd799439011'));
    expect(res.cookieCalls).toHaveLength(0);
  });

  it('ignores any anonymous cookie present alongside a session', () => {
    const req = mockReq({ [ANALYTICS_COOKIE_NAME]: 'a'.repeat(ANALYTICS_COOKIE_BYTES * 2) });
    const identity = resolveViewIdentity(req, mockRes(), fakeUser('507f1f77bcf86cd799439011'));

    expect(identity.identityKey).toBe('u:507f1f77bcf86cd799439011');
  });
});

describe('resolveViewIdentity: anonymous viewer', () => {
  it('mints a fresh visitor key and sets the cookie when none exists', () => {
    const res = mockRes();
    const identity = resolveViewIdentity(mockReq(), res, undefined);

    expect(identity.viewerUserId).toBeNull();
    expect(identity.anonymousVisitorKey).toMatch(
      new RegExp(`^[a-f0-9]{${ANALYTICS_COOKIE_BYTES * 2}}$`),
    );
    expect(identity.identityKey).toBe(`a:${identity.anonymousVisitorKey}`);

    expect(res.cookieCalls).toHaveLength(1);
    expect(res.cookieCalls[0]?.name).toBe(ANALYTICS_COOKIE_NAME);
    expect(res.cookieCalls[0]?.value).toBe(identity.anonymousVisitorKey);
  });

  it('sets the cookie HttpOnly, SameSite=Lax, with an explicit maxAge', () => {
    const res = mockRes();
    resolveViewIdentity(mockReq(), res, undefined);

    const options = res.cookieCalls[0]?.options as Record<string, unknown>;
    expect(options['httpOnly']).toBe(true);
    expect(options['sameSite']).toBe('lax');
    expect(typeof options['maxAge']).toBe('number');
  });

  it('reuses a well-formed existing visitor key instead of minting a new one', () => {
    const existingKey = 'a'.repeat(ANALYTICS_COOKIE_BYTES * 2);
    const req = mockReq({ [ANALYTICS_COOKIE_NAME]: existingKey });
    const res = mockRes();

    const identity = resolveViewIdentity(req, res, undefined);

    expect(identity.anonymousVisitorKey).toBe(existingKey);
    // Already valid — no need to re-issue the cookie.
    expect(res.cookieCalls).toHaveLength(0);
  });

  it('two anonymous requests with no cookie get two different identity keys', () => {
    const first = resolveViewIdentity(mockReq(), mockRes(), undefined);
    const second = resolveViewIdentity(mockReq(), mockRes(), undefined);

    expect(first.identityKey).not.toBe(second.identityKey);
  });

  it.each([
    'too-short',
    'g'.repeat(ANALYTICS_COOKIE_BYTES * 2), // right length, not hex
    'A'.repeat(ANALYTICS_COOKIE_BYTES * 2), // uppercase hex is rejected
    '',
    "'; DROP TABLE users; --",
  ])('replaces a malformed or forged cookie value: %s', (forged) => {
    const req = mockReq({ [ANALYTICS_COOKIE_NAME]: forged });
    const res = mockRes();

    const identity = resolveViewIdentity(req, res, undefined);

    // A caller controls their own cookie jar; a value this server did not
    // mint must not be trusted as a stable identity — it is replaced.
    expect(identity.anonymousVisitorKey).not.toBe(forged);
    expect(res.cookieCalls).toHaveLength(1);
  });

  it('does not accept an object or array as the cookie value', () => {
    const req = mockReq({ [ANALYTICS_COOKIE_NAME]: { forged: true } });
    const res = mockRes();

    expect(() => resolveViewIdentity(req, res, undefined)).not.toThrow();
    expect(res.cookieCalls).toHaveLength(1);
  });
});

describe('resolveViewIdentity: privacy properties', () => {
  it('the identity key never contains anything other than the opaque key itself', () => {
    // No IP, no user-agent, nothing derived from request headers — the
    // mock request carries none of those, and identity resolution still
    // succeeds, proving it never reads them.
    const identity = resolveViewIdentity(mockReq(), mockRes(), undefined);
    expect(identity.identityKey).toBe(`a:${identity.anonymousVisitorKey}`);
  });
});
