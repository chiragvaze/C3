import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import type { UserDocument } from '../users/user.model.js';
import * as analyticsService from './analytics.service.js';
import { resolveViewIdentity } from './viewIdentity.js';
import { analyticsListSchema } from './analytics.validation.js';

/**
 * HTTP layer for analytics (docs/API.md §7, §8, §13). Controllers stay thin
 * (docs/CODING-RULES.md §6) — deduplication, ownership and every counter rule
 * live in the service.
 */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

/** Reject a malformed id before it reaches a query (docs/SECURITY.md §16). */
function articleIdParam(req: Request): string | null {
  const id = req.params['id'];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

/**
 * POST /api/articles/:id/view
 *
 * `optionalAuth`: an anonymous reader's view counts, because published
 * articles are readable without an account (docs/PRD.md §8). The response
 * carries only whether the view was recorded — never the article's count,
 * which is not public (docs/PRD.md §4).
 */
export function recordView(req: Request, res: Response, next: NextFunction): void {
  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  // Resolving the identity is the only part that needs the request and the
  // response, because an anonymous reader may be issued a cookie here.
  const identity = resolveViewIdentity(req, res, req.user);

  analyticsService
    .recordArticleView(id, req.user, identity)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/me/analytics */
export function getOwnAnalytics(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const parsed = analyticsListSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  analyticsService
    .getAuthorAnalytics(user, parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/admin/analytics/overview */
export function getAdminOverview(_req: Request, res: Response, next: NextFunction): void {
  analyticsService
    .getAdminOverview()
    .then((overview) => {
      sendSuccess(res, { overview });
    })
    .catch(next);
}

/** GET /api/admin/analytics/articles */
export function getAdminArticleAnalytics(req: Request, res: Response, next: NextFunction): void {
  const parsed = analyticsListSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  analyticsService
    .getAdminArticleAnalytics(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}
