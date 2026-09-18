import type { CookieOptions, Response } from 'express';
import { isProduction } from '../config/env.js';
import { sessionLifetimeSeconds, type SessionKind } from './jwt.js';

/**
 * Authentication cookie handling (docs/SECURITY.md §3).
 *
 * The JWT lives only in an HTTP-only cookie so page scripts cannot read it,
 * which keeps an XSS bug from turning into stolen sessions. It is never
 * returned in a response body.
 */
export const AUTH_COOKIE_NAME = 'ccc_session';

function baseCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    // Always on in production. Not weakened for local http development.
    secure: isProduction,
    // Lax still sends the cookie on normal top-level navigation while blocking
    // it on cross-site form posts, which covers the common CSRF vectors.
    sameSite: 'lax',
    path: '/',
  };
}

export function setAuthCookie(res: Response, token: string, kind: SessionKind): void {
  const options = baseCookieOptions();

  // "Remember me" gets a persistent cookie; a normal login gets a session
  // cookie that disappears when the browser closes.
  if (kind === 'remember') {
    options.maxAge = sessionLifetimeSeconds(kind) * 1000;
  }

  res.cookie(AUTH_COOKIE_NAME, token, options);
}

export function clearAuthCookie(res: Response): void {
  // Options must match those used when setting, or the browser keeps the cookie.
  res.clearCookie(AUTH_COOKIE_NAME, baseCookieOptions());
}
