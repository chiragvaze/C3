import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { sessionLifetimeSeconds, signSessionToken, verifySessionToken } from './jwt.js';
import { env } from '../config/env.js';

/**
 * Unit coverage of session token signing/verification (docs/SECURITY.md §3;
 * Phase 14).
 *
 * The HTTP suites (`auth.test.ts`, `permissionMatrix.test.ts`) prove the
 * cookie carrying this token behaves correctly; this file proves the token
 * itself — expiry, tampering, algorithm confusion — without paying for a
 * database or an HTTP round trip for each case.
 */

const USER_ID = '507f1f77bcf86cd799439011';

describe('signSessionToken / verifySessionToken', () => {
  it('round-trips a session token', () => {
    const token = signSessionToken(USER_ID, 'session');
    const payload = verifySessionToken(token);

    expect(payload).toEqual({ sub: USER_ID, kind: 'session' });
  });

  it('round-trips a remember-me token', () => {
    const token = signSessionToken(USER_ID, 'remember');
    const payload = verifySessionToken(token);

    expect(payload).toEqual({ sub: USER_ID, kind: 'remember' });
  });

  it('rejects a token signed with a different secret', () => {
    const foreignToken = jwt.sign({ kind: 'session' }, 'a-different-secret-entirely-32-chars', {
      algorithm: 'HS256',
      issuer: 'ccc',
      subject: USER_ID,
      expiresIn: 900,
    });

    expect(verifySessionToken(foreignToken)).toBeNull();
  });

  it('rejects an expired token', () => {
    const expired = jwt.sign({ kind: 'session' }, env.JWT_SECRET, {
      algorithm: 'HS256',
      issuer: 'ccc',
      subject: USER_ID,
      expiresIn: -10, // already expired
    });

    expect(verifySessionToken(expired)).toBeNull();
  });

  it('rejects a token with the wrong issuer', () => {
    const wrongIssuer = jwt.sign({ kind: 'session' }, env.JWT_SECRET, {
      algorithm: 'HS256',
      issuer: 'someone-else',
      subject: USER_ID,
      expiresIn: 900,
    });

    expect(verifySessionToken(wrongIssuer)).toBeNull();
  });

  it('rejects the classic alg:none downgrade attack', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: USER_ID, kind: 'session', iss: 'ccc' }),
    ).toString('base64url');
    const unsigned = `${header}.${payload}.`;

    expect(verifySessionToken(unsigned)).toBeNull();
  });

  it('rejects a token whose payload was tampered with after signing', () => {
    const token = signSessionToken(USER_ID, 'session');
    const [header, , signature] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: '000000000000000000000000', kind: 'session', iss: 'ccc' }),
    ).toString('base64url');

    expect(verifySessionToken(`${header}.${forgedPayload}.${signature}`)).toBeNull();
  });

  it('rejects garbage input rather than throwing', () => {
    expect(verifySessionToken('not-a-jwt-at-all')).toBeNull();
    expect(verifySessionToken('')).toBeNull();
    expect(verifySessionToken('a.b.c')).toBeNull();
  });

  it('rejects a token with a non-string subject', () => {
    const numericSub = jwt.sign({ kind: 'session', sub: 12345 }, env.JWT_SECRET, {
      algorithm: 'HS256',
      issuer: 'ccc',
      expiresIn: 900,
    });

    expect(verifySessionToken(numericSub)).toBeNull();
  });

  it('defaults an unrecognised or missing "kind" claim to "session"', () => {
    const noKind = jwt.sign({}, env.JWT_SECRET, {
      algorithm: 'HS256',
      issuer: 'ccc',
      subject: USER_ID,
      expiresIn: 900,
    });

    expect(verifySessionToken(noKind)).toEqual({ sub: USER_ID, kind: 'session' });
  });
});

describe('sessionLifetimeSeconds', () => {
  it('returns the configured access-token TTL in seconds for a normal session', () => {
    expect(sessionLifetimeSeconds('session')).toBe(env.ACCESS_TOKEN_TTL_MINUTES * 60);
  });

  it('returns the configured remember-me TTL in seconds', () => {
    expect(sessionLifetimeSeconds('remember')).toBe(env.REMEMBER_ME_TTL_DAYS * 24 * 60 * 60);
  });

  it('a signed token actually expires after its reported lifetime', () => {
    const token = signSessionToken(USER_ID, 'session');
    const decoded = jwt.decode(token) as { iat: number; exp: number };

    expect(decoded.exp - decoded.iat).toBe(sessionLifetimeSeconds('session'));
  });
});
