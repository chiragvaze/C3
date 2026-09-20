import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { moderationActionRateLimiter } from '../../middleware/rateLimit.js';
import * as reportController from './report.controller.js';
import { resolveReportSchema } from './report.validation.js';

/**
 * `GET/PATCH /api/admin/reports` — the admin moderation queue (docs/API.md §11).
 *
 * Report *creation* (`POST /api/articles/:id/report`,
 * `POST /api/comments/:id/report`) is mounted alongside its target resource,
 * as it was in Phase 8. Only the queue and resolution live here.
 */
export const adminReportsRouter: Router = Router();

adminReportsRouter.use(requireAuth, requireRole('ADMIN'), moderationActionRateLimiter);

adminReportsRouter.get('/', reportController.listReports);

adminReportsRouter.patch('/:id', validateBody(resolveReportSchema), reportController.resolveReport);
