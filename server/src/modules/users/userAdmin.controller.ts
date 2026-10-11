import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import type { UserDocument } from './user.model.js';
import * as userAdminService from './userAdmin.service.js';
import {
  listAdminUsersQuerySchema,
  type AccountStatusInput,
  type PublishingPermissionInput,
  type ReviewerAssignmentInput,
  type TeacherApprovalInput,
} from './userAdmin.validation.js';

/** HTTP layer for admin user management (docs/API.md §13). */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

/** A malformed id is simply a user that does not exist. */
function idParam(req: Request): string | null {
  const id = req.params['id'];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

/** GET /api/admin/users */
export function listUsers(req: Request, res: Response, next: NextFunction): void {
  const parsed = listAdminUsersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  userAdminService
    .listUsers(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

type Action<TInput> = (
  admin: UserDocument,
  targetId: string,
  input: TInput,
) => Promise<userAdminService.AdminUserActionResult>;

function handleAction<TInput>(action: Action<TInput>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const admin = requireUser(req, next);
    if (!admin) return;

    const id = idParam(req);
    if (!id) {
      next(ApiError.notFound('User not found.'));
      return;
    }

    action(admin, id, req.body as TInput)
      .then((result) => {
        sendSuccess(res, result);
      })
      .catch(next);
  };
}

/** PATCH /api/admin/users/:id/teacher-approval */
export const setTeacherApproval = handleAction<TeacherApprovalInput>(
  userAdminService.setTeacherApproval,
);

/** PATCH /api/admin/users/:id/reviewer */
export const setReviewer = handleAction<ReviewerAssignmentInput>(userAdminService.setReviewer);

/** PATCH /api/admin/users/:id/publishing */
export const setPublishingPermission = handleAction<PublishingPermissionInput>(
  userAdminService.setPublishingPermission,
);

/** PATCH /api/admin/users/:id/status */
export const setAccountStatus = handleAction<AccountStatusInput>(userAdminService.setAccountStatus);
