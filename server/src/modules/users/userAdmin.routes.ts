import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { requireRole } from '../../middleware/authorize.js';
import { adminUserManagementRateLimiter } from '../../middleware/rateLimit.js';
import * as userAdminController from './userAdmin.controller.js';
import {
  accountStatusSchema,
  reviewerAssignmentSchema,
  teacherApprovalSchema,
} from './userAdmin.validation.js';

/**
 * `/api/admin/users` — admin user management (docs/API.md §13).
 *
 * ADMIN only, for every route, before anything else runs. The limiter follows
 * authentication so it counts per administrator account rather than per
 * (shared) proxy address (docs/SECURITY.md §11).
 */
export const adminUsersRouter: Router = Router();

adminUsersRouter.use(requireAuth, requireRole('ADMIN'), adminUserManagementRateLimiter);

adminUsersRouter.get('/', userAdminController.listUsers);

adminUsersRouter.patch(
  '/:id/teacher-approval',
  validateBody(teacherApprovalSchema),
  userAdminController.setTeacherApproval,
);

adminUsersRouter.patch(
  '/:id/reviewer',
  validateBody(reviewerAssignmentSchema),
  userAdminController.setReviewer,
);

adminUsersRouter.patch(
  '/:id/status',
  validateBody(accountStatusSchema),
  userAdminController.setAccountStatus,
);
