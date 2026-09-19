import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { optionalAuth, requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import {
  articleWriteRateLimiter,
  publicReadRateLimiter,
  publishingActionRateLimiter,
} from '../../middleware/rateLimit.js';
import * as articleController from './article.controller.js';
import * as publishingController from '../publishing/publishing.controller.js';
import { createArticleSchema, updateArticleSchema } from './article.validation.js';
import { scheduleArticleSchema, setFeaturedSchema } from '../publishing/publishing.validation.js';

/**
 * Article routes mounted at `/api/articles` (docs/API.md §3, §5).
 *
 * Route order matters: `/:slug` is a catch-all, so every fixed segment and
 * every `/:id/...` action must be declared before it.
 */
export const articlesRouter: Router = Router();

/**
 * The public listing (docs/API.md §3).
 *
 * Declared first so the bare path is not captured by `/:slug`. No
 * authentication: published articles are readable by anyone
 * (docs/PRD.md §8).
 */
articlesRouter.get('/', publicReadRateLimiter, articleController.listPublishedArticles);

articlesRouter.post(
  '/',
  requireAuth,
  articleWriteRateLimiter,
  validateBody(createArticleSchema),
  articleController.createArticle,
);

// Ordered before `/:slug` so these are not swallowed by it.
articlesRouter.get('/:id/versions', requireAuth, articleController.listVersions);

articlesRouter.post(
  '/:id/versions',
  requireAuth,
  articleWriteRateLimiter,
  articleController.createVersion,
);

// Workflow transitions. No request body: the target state is determined by the
// server from the article's current status, never supplied by the client.
articlesRouter.post(
  '/:id/submit',
  requireAuth,
  articleWriteRateLimiter,
  articleController.submitArticle,
);

articlesRouter.post(
  '/:id/withdraw',
  requireAuth,
  articleWriteRateLimiter,
  articleController.withdrawArticle,
);

/**
 * Publishing (docs/API.md §5).
 *
 * Restricted to ADMIN: `docs/PRD.md` §22 gives publication and scheduling to
 * administrators, and §6.1/§6.3 grant neither to authors nor to reviewers. The
 * status precondition is re-asserted inside each atomic update.
 *
 * `/:id/schedule/cancel` is declared before `/:id/schedule` so the more
 * specific path wins.
 */
const adminOnly = requireRole('ADMIN');

articlesRouter.post(
  '/:id/schedule/cancel',
  requireAuth,
  adminOnly,
  publishingActionRateLimiter,
  publishingController.cancelSchedule,
);

articlesRouter.post(
  '/:id/schedule',
  requireAuth,
  adminOnly,
  publishingActionRateLimiter,
  validateBody(scheduleArticleSchema),
  publishingController.scheduleArticle,
);

articlesRouter.post(
  '/:id/publish',
  requireAuth,
  adminOnly,
  publishingActionRateLimiter,
  publishingController.publishArticle,
);

articlesRouter.post(
  '/:id/unpublish',
  requireAuth,
  adminOnly,
  publishingActionRateLimiter,
  publishingController.unpublishArticle,
);

/**
 * Featured (docs/API.md §5, docs/PRD.md §21).
 *
 * Open to REVIEWER as well as ADMIN because the documented workflow has two
 * actors. Which half of it the caller performs — nomination or the featured
 * decision itself — is resolved from their role inside the service; a reviewer
 * can never set `isFeatured`.
 */
articlesRouter.patch(
  '/:id/featured',
  requireAuth,
  requireRole('REVIEWER', 'ADMIN'),
  publishingActionRateLimiter,
  validateBody(setFeaturedSchema),
  publishingController.setFeatured,
);

articlesRouter.patch(
  '/:id',
  requireAuth,
  articleWriteRateLimiter,
  validateBody(updateArticleSchema),
  articleController.updateArticle,
);

articlesRouter.delete('/:id', requireAuth, articleController.deleteArticle);

// Published articles are public; unpublished ones resolve only for their
// author or an administrator, hence optional rather than required
// authentication.
articlesRouter.get(
  '/:slug',
  publicReadRateLimiter,
  optionalAuth,
  articleController.getArticleBySlug,
);
