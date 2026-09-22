import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import {
  commentRateLimiter,
  engagementRateLimiter,
  reportRateLimiter,
} from '../../middleware/rateLimit.js';
import * as commentController from './comment.controller.js';
import * as interactionController from '../interactions/interaction.controller.js';
import * as reportController from '../reports/report.controller.js';
import { updateCommentSchema } from './comment.validation.js';
import { createReportSchema } from '../reports/report.validation.js';

/**
 * Comment routes mounted at `/api/comments` (docs/API.md §6).
 *
 * The collection-level routes — listing and posting — hang off the article
 * (`/api/articles/:id/comments`) and live in the article router, because that
 * is the path the documentation defines.
 *
 * Every route here is authenticated: editing, deleting, liking and reporting
 * all require a session. Ownership is enforced again inside the service, and
 * again inside the update filter.
 */
export const commentsRouter: Router = Router();

commentsRouter.use(requireAuth);

commentsRouter.patch(
  '/:id',
  commentRateLimiter,
  validateBody(updateCommentSchema),
  commentController.updateComment,
);

commentsRouter.delete('/:id', commentRateLimiter, commentController.deleteComment);

// No body: the toggle's direction is derived from stored state, never sent.
commentsRouter.post('/:id/like', engagementRateLimiter, interactionController.toggleCommentLike);

commentsRouter.post(
  '/:id/report',
  reportRateLimiter,
  validateBody(createReportSchema),
  reportController.reportComment,
);
