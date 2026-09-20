import { Router, type NextFunction, type Request, type Response } from 'express';
import { optionalAuth } from '../../middleware/authenticate.js';
import { publicReadRateLimiter, searchRateLimiter } from '../../middleware/rateLimit.js';
import * as discoveryController from './discovery.controller.js';

/**
 * Discovery routes mounted at the API root (docs/API.md §15, Phase 9
 * decision BD-5 — exactly these three public endpoints; `GET /api/me/feed`
 * is mounted alongside the rest of `/api/me` in `users/user.routes.ts`).
 *
 * `optionalAuth`: every discovery read is public, and a signed-in caller
 * additionally receives their own `viewer` state on each article
 * (docs/PRD.md §8).
 */
export const discoveryRouter: Router = Router();

/**
 * `searchRateLimiter` applies only to requests that actually carry `q`
 * (docs/SECURITY.md §11 — "expensive search"), so plain Explore browsing is
 * governed by `publicReadRateLimiter` alone.
 */
function searchRateLimiterIfQuery(req: Request, res: Response, next: NextFunction): void {
  const q = req.query['q'];
  if (typeof q === 'string' && q.trim().length > 0) {
    searchRateLimiter(req, res, next);
    return;
  }
  next();
}

discoveryRouter.get(
  '/explore',
  publicReadRateLimiter,
  searchRateLimiterIfQuery,
  optionalAuth,
  discoveryController.explore,
);

discoveryRouter.get('/trending', publicReadRateLimiter, optionalAuth, discoveryController.trending);

discoveryRouter.get('/featured', publicReadRateLimiter, optionalAuth, discoveryController.featured);
