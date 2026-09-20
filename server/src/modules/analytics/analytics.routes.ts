import { Router } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { publicReadRateLimiter } from '../../middleware/rateLimit.js';
import * as analyticsController from './analytics.controller.js';

/**
 * Admin analytics, mounted at `/api/admin/analytics` (docs/API.md §13,
 * Phase 10 decision BD-11).
 *
 * ADMIN only: `docs/PRD.md` §6.4 grants platform analytics to Admin alone,
 * and §6.3 grants a Reviewer none. Moderation figures — reports, removal
 * requests, audit data — are deliberately absent; they belong to the
 * admin/moderation phase.
 *
 * `publicReadRateLimiter` covers these as "sensitive Admin APIs"
 * (docs/SECURITY.md §11) without inventing a new ceiling for two read-only
 * endpoints.
 */
export const adminAnalyticsRouter: Router = Router();

const adminOnly = requireRole('ADMIN');

adminAnalyticsRouter.get(
  '/overview',
  requireAuth,
  adminOnly,
  publicReadRateLimiter,
  analyticsController.getAdminOverview,
);

adminAnalyticsRouter.get(
  '/articles',
  requireAuth,
  adminOnly,
  publicReadRateLimiter,
  analyticsController.getAdminArticleAnalytics,
);
