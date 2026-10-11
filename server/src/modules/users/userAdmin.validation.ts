import { z } from 'zod';
import { ACCOUNT_STATUSES, TEACHER_APPROVAL_STATUSES, USER_ROLES } from './user.types.js';

/**
 * Admin user management request schemas (docs/API.md §13).
 *
 * Each action body carries one field, and `strictObject` rejects anything
 * else — in particular there is no `role` field anywhere, so no request can
 * name an arbitrary role. The only roles these endpoints ever write are
 * REVIEWER (grant) and the account's own registered identity (revoke).
 */

/** `GET /api/admin/users` query. */
export const listAdminUsersQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .max(100, 'Search terms must be at most 100 characters.')
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  role: z.enum(USER_ROLES).optional(),
  accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
  teacherApprovalStatus: z.enum(TEACHER_APPROVAL_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListAdminUsersInput = z.infer<typeof listAdminUsersQuerySchema>;

/** `PATCH /api/admin/users/:id/teacher-approval` */
export const teacherApprovalSchema = z.strictObject({
  status: z.enum(['APPROVED', 'REJECTED'], { message: 'Choose APPROVED or REJECTED.' }),
});

export type TeacherApprovalInput = z.infer<typeof teacherApprovalSchema>;

/** `PATCH /api/admin/users/:id/reviewer` — grant (`true`) or revoke (`false`). */
export const reviewerAssignmentSchema = z.strictObject({
  reviewer: z.boolean({ message: 'reviewer must be true or false.' }),
});

export type ReviewerAssignmentInput = z.infer<typeof reviewerAssignmentSchema>;

/** `PATCH /api/admin/users/:id/publishing` — grant (`true`) or revoke (`false`). */
export const publishingPermissionSchema = z.strictObject({
  canPublish: z.boolean({ message: 'canPublish must be true or false.' }),
});

export type PublishingPermissionInput = z.infer<typeof publishingPermissionSchema>;

/** `PATCH /api/admin/users/:id/status` — archive or restore. */
export const accountStatusSchema = z.strictObject({
  status: z.enum(ACCOUNT_STATUSES, { message: 'Choose ACTIVE or ARCHIVED.' }),
});

export type AccountStatusInput = z.infer<typeof accountStatusSchema>;
