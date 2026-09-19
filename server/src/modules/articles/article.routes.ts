import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { optionalAuth, requireAuth } from '../../middleware/authenticate.js';
import { articleWriteRateLimiter } from '../../middleware/rateLimit.js';
import * as articleController from './article.controller.js';
import { createArticleSchema, updateArticleSchema } from './article.validation.js';

/**
 * Article routes mounted at `/api/articles` (docs/API.md §3).
 *
 * `POST /:id/submit` and `POST /:id/withdraw` belong to the Submission phase.
 * `GET /api/articles` (the public list) arrives with publishing.
 * `POST /:id/versions` belongs to Phase 4's version-creation step.
 */
export const articlesRouter: Router = Router();

articlesRouter.post(
  '/',
  requireAuth,
  articleWriteRateLimiter,
  validateBody(createArticleSchema),
  articleController.createArticle,
);

// Ordered before `/:slug` so the versions route is not swallowed by it.
articlesRouter.get('/:id/versions', requireAuth, articleController.listVersions);

articlesRouter.patch(
  '/:id',
  requireAuth,
  articleWriteRateLimiter,
  validateBody(updateArticleSchema),
  articleController.updateArticle,
);

articlesRouter.delete('/:id', requireAuth, articleController.deleteArticle);

// Published articles are public; unpublished ones resolve only for their
// author, hence optional rather than required authentication.
articlesRouter.get('/:slug', optionalAuth, articleController.getArticleBySlug);
