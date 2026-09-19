import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { optionalAuth, requireAuth } from '../../middleware/authenticate.js';
import { articleWriteRateLimiter } from '../../middleware/rateLimit.js';
import * as articleController from './article.controller.js';
import { createArticleSchema, updateArticleSchema } from './article.validation.js';

/**
 * Article routes mounted at `/api/articles` (docs/API.md §3).
 *
 * `GET /api/articles` (the public list) arrives with publishing.
 */
export const articlesRouter: Router = Router();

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
