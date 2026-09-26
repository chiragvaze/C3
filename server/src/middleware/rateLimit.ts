import rateLimit, { ipKeyGenerator, type Options } from 'express-rate-limit';
import type { Request, Response } from 'express';
import { isTest } from '../config/env.js';
import { ERROR_CODES } from '../types/api.types.js';
import { sendError } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';

/**
 * Rate limiting (docs/SECURITY.md §11).
 *
 * Every limiter here is endpoint-specific rather than one global ceiling: the
 * cost of an abusive request and the shape of normal use differ enormously
 * between signing in, autosaving a draft and scrolling a feed, and a single
 * number would have to be wrong for most of them.
 *
 * Limits are relaxed under NODE_ENV=test so the suite is not throttled.
 * `enforceInTest` opts an individual limiter back in, which is how the
 * behaviour itself — the 429 status, the error envelope, the headers — is
 * covered rather than assumed (see `middleware/httpSecurity.test.ts`).
 */

function handler(req: Request, res: Response): void {
  logger.warn(`Rate limit reached for ${req.method} ${req.originalUrl}.`);
  sendError(
    res,
    429,
    ERROR_CODES.RATE_LIMITED,
    'Too many attempts. Please wait a few minutes and try again.',
  );
}

export function createLimiter(options: {
  windowMs: number;
  limit: number;
  keyFn?: Options['keyGenerator'];
  enforceInTest?: boolean;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: isTest && options.enforceInTest !== true ? 10_000 : options.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler,
    ...(options.keyFn ? { keyGenerator: options.keyFn } : {}),
  });
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** Registration: slow down bulk account creation. */
export const registerRateLimiter = createLimiter({ windowMs: HOUR, limit: 5 });

/** Login: throttles credential stuffing from a single client address. */
export const loginRateLimiter = createLimiter({ windowMs: 15 * MINUTE, limit: 10 });

/**
 * Login, keyed by the account being tried rather than by the caller.
 *
 * The IP-keyed limiter above is the wrong shape for the attack that matters
 * most: guessing one known person's password from a botnet costs the attacker
 * one request per address, so a per-IP ceiling never fires. Keying on the
 * submitted email bounds attempts against an *account* no matter how many
 * addresses they arrive from.
 *
 * Deliberately not an account lockout — that would hand any stranger a way to
 * lock a colleague out of their account by failing a few sign-ins. It is a
 * short rolling window, and it never reveals whether the address exists: an
 * unknown address is throttled exactly like a known one.
 */
export const loginAccountRateLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  keyFn: loginAccountKey,
});

/**
 * The bucket a login attempt counts against.
 *
 * Exported so the keying — the whole point of this limiter — is testable: the
 * ceiling itself is relaxed under NODE_ENV=test, but which bucket an attempt
 * lands in is not something a live request can demonstrate from one address.
 */
export function loginAccountKey(req: Request): string {
  const body = req.body as { email?: unknown } | undefined;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

  // No readable address (malformed body): fall back to the caller's address,
  // normalised for IPv6 as express-rate-limit requires.
  return email === '' ? ipKeyGenerator(req.ip ?? '') : `account:${email}`;
}

/**
 * Admin bootstrap attempts (docs/SECURITY.md §6.1).
 *
 * Mounted after authentication and keyed on the account, so the ceiling is
 * per caller rather than per proxy address that many readers may share. The
 * token is far too long to guess; this bounds a scripted attempt anyway.
 */
export const adminBootstrapRateLimiter = createLimiter({
  windowMs: HOUR,
  limit: 5,
  keyFn: (req) => (req.user ? `user:${req.user.id as string}` : ipKeyGenerator(req.ip ?? '')),
});

/**
 * Admin user management — listing and every account change (docs/API.md §13).
 *
 * `docs/SECURITY.md` §11 names "sensitive Admin APIs". Keyed on the
 * administrator's account (it is mounted after `requireAuth` and
 * `requireRole('ADMIN')`), so one administrator's work is bounded on its own
 * rather than sharing a proxy bucket with everyone else. Generous enough for
 * paging and filtering a user list.
 */
export const adminUserManagementRateLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  limit: 120,
  keyFn: (req) => (req.user ? `user:${req.user.id as string}` : ipKeyGenerator(req.ip ?? '')),
});

/** Password reset requests: also limits using the endpoint as a mail cannon. */
export const passwordResetRateLimiter = createLimiter({ windowMs: HOUR, limit: 5 });

/** Token submission endpoints: bounds brute-forcing a token value. */
export const tokenSubmissionRateLimiter = createLimiter({ windowMs: HOUR, limit: 10 });

/** Profile edits: a normal user saves occasionally, not in bulk. */
export const profileUpdateRateLimiter = createLimiter({ windowMs: 15 * MINUTE, limit: 20 });

/**
 * Username changes: each one consumes a name permanently and appends to
 * history, so the ceiling is deliberately low.
 */
export const usernameChangeRateLimiter = createLimiter({ windowMs: HOUR, limit: 5 });

/**
 * Article writes, including autosave.
 *
 * `docs/SECURITY.md` §11 does not name article endpoints, but autosave makes
 * this the highest-frequency authenticated write in the product, so the
 * ceiling is set generously above normal editing rather than left absent.
 */
export const articleWriteRateLimiter = createLimiter({ windowMs: 5 * MINUTE, limit: 120 });

/**
 * Reviewer actions — claiming, releasing, deciding.
 *
 * Bounded so a script cannot hammer the claim endpoint to win every race, but
 * generous enough for a reviewer working through a queue.
 */
export const reviewActionRateLimiter = createLimiter({ windowMs: 5 * MINUTE, limit: 60 });

/**
 * Publishing actions — publish, schedule, cancel, unpublish, featured.
 *
 * `docs/SECURITY.md` §11 names "sensitive Admin APIs", which these are: each
 * one changes what the public can see.
 */
export const publishingActionRateLimiter = createLimiter({ windowMs: 15 * MINUTE, limit: 60 });

/**
 * Public article reads.
 *
 * The first endpoints in the product reachable with no session at all, so the
 * client IP is the only key available. The ceiling is set well above ordinary
 * reading so a person browsing the archive is never throttled.
 */
export const publicReadRateLimiter = createLimiter({ windowMs: MINUTE, limit: 120 });

/**
 * Comment creation and editing.
 *
 * `docs/SECURITY.md` §11 names "comments" explicitly. Set well above normal
 * discussion so a conversation is never throttled, but low enough to stop a
 * script filling a thread.
 */
export const commentRateLimiter = createLimiter({ windowMs: 5 * MINUTE, limit: 30 });

/**
 * Reporting.
 *
 * Also named by `docs/SECURITY.md` §11. Deliberately tight: reports feed a
 * human moderation queue, and a flood of them is itself a form of abuse.
 */
export const reportRateLimiter = createLimiter({ windowMs: HOUR, limit: 20 });

/**
 * Engagement toggles — article likes, reposts, bookmarks, comment likes.
 *
 * Phase 8 (decision A8) deliberately left these unlimited: `docs/SECURITY.md`
 * §11 does not name them, and they are idempotent toggles guarded by unique
 * indexes, so no amount of repetition corrupts the data.
 *
 * Phase 13 revisits that, because "idempotent" bounds the *result*, not the
 * *cost*: each toggle is still an authenticated database write plus a counter
 * update, and a signed-in script flipping one bookmark in a loop is a cheap
 * way to load the database. The ceiling is therefore set far above what a
 * person can produce by clicking — roughly two actions a second, sustained —
 * so the documented behaviour is unchanged for every real user.
 */
export const engagementRateLimiter = createLimiter({ windowMs: 5 * MINUTE, limit: 600 });

/**
 * Article views — `docs/SECURITY.md` §11 names "views" explicitly.
 *
 * Generous, because it governs ordinary reading: a reader opening many
 * articles in a session must never be throttled. It is not the
 * anti-inflation control — the 24-hour deduplication window is
 * (docs/PRD.md §28, Phase 10 decision BD-3) — it only bounds how fast a
 * client discarding its analytics cookie could manufacture identities.
 */
export const viewRateLimiter = createLimiter({ windowMs: MINUTE, limit: 120 });

/**
 * Search — `docs/SECURITY.md` §11 names "expensive search" explicitly.
 *
 * Applied in addition to `publicReadRateLimiter`, only on requests that carry
 * a `q` parameter, so ordinary browsing of Explore is never throttled by it.
 */
export const searchRateLimiter = createLimiter({ windowMs: MINUTE, limit: 30 });

/**
 * Admin moderation and audit endpoints (Phase 11) — the reports queue and
 * resolution, the removal-requests queue and resolution, and the audit-log
 * viewer. `docs/SECURITY.md` §11 names "sensitive Admin APIs" explicitly.
 */
export const moderationActionRateLimiter = createLimiter({ windowMs: 15 * MINUTE, limit: 60 });
