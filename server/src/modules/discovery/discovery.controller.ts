import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as discoveryService from './discovery.service.js';
import {
  exploreQuerySchema,
  featuredQuerySchema,
  feedQuerySchema,
  trendingQuerySchema,
} from './discovery.validation.js';

/**
 * HTTP layer for discovery (docs/API.md §15). Controllers stay thin
 * (docs/CODING-RULES.md §6) — every rule lives in the service.
 */

/**
 * `q` gets its own error code (`SEARCH_QUERY_INVALID`) so the client can
 * attribute the failure to the search box specifically, rather than a
 * generic query-validation failure.
 */
function searchOrValidationError(issues: { path: PropertyKey[] }[]): ApiError {
  const isSearchIssue = issues.some((issue) => issue.path.join('.') === 'q');

  if (isSearchIssue) {
    return new ApiError(
      400,
      ERROR_CODES.SEARCH_QUERY_INVALID,
      'Search text must be between 2 and 100 characters.',
    );
  }

  return ApiError.validation('Invalid query parameters.');
}

/** GET /api/explore */
export function explore(req: Request, res: Response, next: NextFunction): void {
  const parsed = exploreQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    next(searchOrValidationError(parsed.error.issues));
    return;
  }

  discoveryService
    .explore(parsed.data, req.user)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/trending */
export function trending(req: Request, res: Response, next: NextFunction): void {
  const parsed = trendingQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  discoveryService
    .listTrending(parsed.data, req.user)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/featured */
export function featured(req: Request, res: Response, next: NextFunction): void {
  const parsed = featuredQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  discoveryService
    .listFeatured(parsed.data, req.user)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/me/feed */
export function feed(req: Request, res: Response, next: NextFunction): void {
  let user;
  try {
    user = getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return;
  }

  const parsed = feedQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  discoveryService
    .getFeed(user, parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}
