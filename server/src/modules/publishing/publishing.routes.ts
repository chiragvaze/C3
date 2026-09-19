import { Router } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import * as publishingController from './publishing.controller.js';

/**
 * `GET /api/admin/articles` — the administrator's publishing queue.
 *
 * Not in `docs/API.md`, which defines no admin article listing; the documented
 * Phase 7 "Admin publishing UI" cannot exist without one. Deliberately minimal
 * — an optional status filter and pagination — so it does not grow into the
 * article-management surface that belongs to the admin phase.
 */
export const adminArticlesRouter: Router = Router();

adminArticlesRouter.use(requireAuth, requireRole('ADMIN'));

adminArticlesRouter.get('/', publishingController.listAdminArticles);
