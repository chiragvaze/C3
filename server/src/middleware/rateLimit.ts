import rateLimit, { type Options } from 'express-rate-limit';
import type { Request, Response } from 'express';
import { isTest } from '../config/env.js';
import { ERROR_CODES } from '../types/api.types.js';
import { sendError } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';

/**
 * Rate limiting for authentication endpoints (docs/SECURITY.md §11).
 *
 * `docs/DEVELOPMENT-PLAN.md` schedules a comprehensive rate-limiting pass for
 * Phase 13, but the endpoints this phase introduces — login, registration,
 * verification and password reset — are exactly the ones §11 names, so they
 * ship protected rather than being left open until then.
 *
 * Limits are relaxed under NODE_ENV=test so the suite is not throttled.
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

function createLimiter(options: {
  windowMs: number;
  limit: number;
  keyFn?: Options['keyGenerator'];
}) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: isTest ? 10_000 : options.limit,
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

/** Login: throttles credential stuffing against a single address and IP. */
export const loginRateLimiter = createLimiter({ windowMs: 15 * MINUTE, limit: 10 });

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

// No limiter is defined for likes, reposts or bookmarks. `docs/SECURITY.md`
// §11 does not name them, they are idempotent toggles guarded by unique
// indexes, and inventing a ceiling for them would be an undocumented
// restriction on ordinary reading behaviour (Phase 8 decision A8).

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
