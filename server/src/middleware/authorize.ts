import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError.js';
import { getAuthenticatedUser } from './authenticate.js';
import type { UserRole } from '../modules/users/user.types.js';
import { hasPublishingPermission } from '../modules/users/permissions.js';

/**
 * Role-based access control foundation (docs/SECURITY.md §6).
 *
 * The role is read from the database-loaded user attached by `requireAuth` —
 * never from a header, body field or token claim. Always mount behind
 * `requireAuth`.
 *
 * Phase 1 provides the mechanism; the routes that use it arrive with the
 * phases that introduce reviewer and admin functionality.
 */
export function requireRole(...allowedRoles: readonly UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const user = getAuthenticatedUser(req);

      if (!allowedRoles.includes(user.role as UserRole)) {
        // Deliberately does not reveal which role would have been sufficient.
        next(ApiError.forbidden('You do not have permission to perform this action.'));
        return;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Publishing capability (docs/SECURITY.md §6.3): ADMIN, or a REVIEWER an
 * administrator has explicitly granted publishing permission.
 *
 * Read from the database-loaded user on every request, so a revoked grant
 * stops working immediately. The response is the same generic 403 a role
 * check gives. Always mount behind `requireAuth`.
 */
export function requirePublishingPermission(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    const user = getAuthenticatedUser(req);

    if (!hasPublishingPermission(user)) {
      next(ApiError.forbidden('You do not have permission to perform this action.'));
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
}
