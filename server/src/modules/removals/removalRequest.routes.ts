import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { moderationActionRateLimiter } from '../../middleware/rateLimit.js';
import * as removalRequestController from './removalRequest.controller.js';
import { resolveRemovalRequestSchema } from './removalRequest.validation.js';

/**
 * `GET/PATCH /api/admin/removal-requests` (docs/API.md §12, Phase 11).
 *
 * `POST /api/articles/:id/removal-request` is the author-facing half and is
 * mounted alongside the rest of the article routes.
 */
export const adminRemovalRequestsRouter: Router = Router();

adminRemovalRequestsRouter.use(requireAuth, requireRole('ADMIN'), moderationActionRateLimiter);

adminRemovalRequestsRouter.get('/', removalRequestController.listRemovalRequests);

adminRemovalRequestsRouter.patch(
  '/:id',
  validateBody(resolveRemovalRequestSchema),
  removalRequestController.resolveRemovalRequest,
);
