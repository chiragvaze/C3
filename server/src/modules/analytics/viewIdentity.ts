import { randomBytes } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import type { Types } from 'mongoose';
import { isProduction } from '../../config/env.js';
import type { UserDocument } from '../users/user.model.js';
import {
  ANALYTICS_COOKIE_BYTES,
  ANALYTICS_COOKIE_MAX_AGE_MS,
  ANALYTICS_COOKIE_NAME,
} from './analytics.constants.js';

/**
 * Who is looking at this article (Phase 10 decisions BD-3, BD-4).
 *
 * A signed-in reader is identified by their user id. An anonymous reader is
 * identified by an opaque random value in an analytics-only cookie.
 *
 * Deliberately absent: IP addresses and user-agent fingerprints. Neither is
 * read, derived from, stored or logged — the cookie is the only anonymous
 * identifier, it means nothing outside this system, and it is never returned
 * by any endpoint (docs/SECURITY.md §19).
 */

export interface ViewIdentity {
  /** The deduplication key: `u:<userId>` or `a:<visitorKey>`. Never exposed. */
  identityKey: string;
  viewerUserId: Types.ObjectId | null;
  anonymousVisitorKey: string | null;
}

/** A value this server minted: exactly `ANALYTICS_COOKIE_BYTES` of hex. */
const VISITOR_KEY_PATTERN = new RegExp(`^[a-f0-9]{${String(ANALYTICS_COOKIE_BYTES * 2)}}$`);

function analyticsCookieOptions(): CookieOptions {
  return {
    // Not readable by page scripts. It is not a credential, but it is still
    // the one identifier an anonymous reader carries, so it is not handed to
    // JavaScript either.
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: ANALYTICS_COOKIE_MAX_AGE_MS,
  };
}

function readVisitorKey(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[ANALYTICS_COOKIE_NAME];

  // A caller controls their own cookie jar, so the stored value is validated
  // rather than trusted: only a well-formed key this server could have minted
  // is accepted, and anything else is replaced.
  return typeof raw === 'string' && VISITOR_KEY_PATTERN.test(raw) ? raw : undefined;
}

/**
 * Resolve the viewer, issuing an anonymous key when one is needed.
 *
 * A reader who discards the cookie on every request looks like a new visitor
 * each time; `viewRateLimiter` is what bounds that (docs/SECURITY.md §11),
 * and the resulting inflation is capped at the limiter's ceiling rather than
 * being unbounded.
 */
export function resolveViewIdentity(
  req: Request,
  res: Response,
  viewer: UserDocument | undefined,
): ViewIdentity {
  if (viewer) {
    return {
      identityKey: `u:${viewer.id as string}`,
      viewerUserId: viewer._id,
      anonymousVisitorKey: null,
    };
  }

  const existing = readVisitorKey(req);
  const visitorKey = existing ?? randomBytes(ANALYTICS_COOKIE_BYTES).toString('hex');

  if (!existing) {
    res.cookie(ANALYTICS_COOKIE_NAME, visitorKey, analyticsCookieOptions());
  }

  return {
    identityKey: `a:${visitorKey}`,
    viewerUserId: null,
    anonymousVisitorKey: visitorKey,
  };
}
