import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError.js';
import { ERROR_CODES } from '../types/api.types.js';
import { AUTH_COOKIE_NAME, clearAuthCookie } from '../utils/cookies.js';
import { verifySessionToken } from '../utils/jwt.js';
import { findById } from '../modules/users/user.repository.js';
import type { UserDocument } from '../modules/users/user.model.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requireAuth` / `optionalAuth`. Never set from client input. */
      user?: UserDocument;
    }
  }
}

function readSessionCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[AUTH_COOKIE_NAME];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

/**
 * Resolve the current user from the session cookie.
 *
 * The user is loaded from the database on every request rather than trusted
 * from the token payload, so role changes, archival and deletion take effect
 * immediately (docs/SECURITY.md §1, §6).
 */
async function resolveUser(req: Request): Promise<UserDocument | null> {
  const token = readSessionCookie(req);
  if (!token) return null;

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const user = await findById(payload.sub);
  if (!user) return null;

  // A session must not survive archival or an unverified state.
  if (user.accountStatus !== 'ACTIVE' || !user.emailVerified) return null;

  return user;
}

/** Rejects the request with 401 when there is no valid session. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  resolveUser(req)
    .then((user) => {
      if (!user) {
        // Drop a cookie that can no longer produce a session.
        if (readSessionCookie(req)) clearAuthCookie(res);
        next(ApiError.unauthorized('You must be signed in to do that.'));
        return;
      }
      req.user = user;
      next();
    })
    .catch(next);
}

/** Attaches the user when present, but allows anonymous access. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  resolveUser(req)
    .then((user) => {
      if (user) req.user = user;
      next();
    })
    .catch(next);
}

/**
 * Read the authenticated user, or fail loudly.
 *
 * Guards against a route being mounted without `requireAuth` in front of it.
 */
export function getAuthenticatedUser(req: Request): UserDocument {
  if (!req.user) {
    throw new ApiError(401, ERROR_CODES.AUTH_REQUIRED, 'You must be signed in to do that.');
  }
  return req.user;
}
