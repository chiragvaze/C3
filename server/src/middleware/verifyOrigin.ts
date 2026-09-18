import type { NextFunction, Request, Response } from 'express';
import { env, isTest } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';

/**
 * Origin validation for state-changing requests (docs/SECURITY.md §12).
 *
 * The session cookie is `SameSite=Lax`, which already blocks cross-site form
 * posts. This adds the second half of the documented "SameSite cookies plus
 * CSRF/origin validation" strategy by rejecting non-GET requests that declare
 * an origin other than the configured client.
 *
 * A full token-based CSRF scheme is part of the Phase 13 security pass.
 */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function verifyOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method) || isTest) {
    next();
    return;
  }

  const expected = new URL(env.CLIENT_URL).origin;
  const origin = originOf(req.get('origin')) ?? originOf(req.get('referer'));

  // Same-origin requests from non-browser clients (curl, server-to-server) send
  // neither header; they carry no ambient cookie authority, so they pass.
  if (origin === null || origin === expected) {
    next();
    return;
  }

  logger.warn(`Blocked cross-origin ${req.method} ${req.originalUrl}.`);
  next(ApiError.forbidden('Request origin is not allowed.'));
}
