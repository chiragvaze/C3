import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { articleWriteRateLimiter } from '../../middleware/rateLimit.js';
import * as tagController from './tag.controller.js';
import { createTagSchema } from '../articles/article.validation.js';

/**
 * `GET /api/tags` and `POST /api/tags` (docs/API.md §9).
 *
 * `PATCH /api/admin/tags/:id` belongs to the Admin phase.
 */
export const tagsRouter: Router = Router();

tagsRouter.get('/', tagController.listTags);

tagsRouter.post(
  '/',
  requireAuth,
  articleWriteRateLimiter,
  validateBody(createTagSchema),
  tagController.createTag,
);
