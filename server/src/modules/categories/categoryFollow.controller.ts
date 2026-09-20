import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as categoryFollowService from './categoryFollow.service.js';
import type { UserDocument } from '../users/user.model.js';

/**
 * HTTP layer for category following (docs/API.md §10). Controllers stay thin
 * (docs/CODING-RULES.md §6).
 */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

function categoryIdParam(req: Request): string | null {
  const id = req.params['id'];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

/** POST /api/categories/:id/follow */
export function followCategory(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = categoryIdParam(req);
  if (!id) {
    next(new ApiError(404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Category not found.'));
    return;
  }

  categoryFollowService
    .followCategory(user, id)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** DELETE /api/categories/:id/follow */
export function unfollowCategory(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = categoryIdParam(req);
  if (!id) {
    next(new ApiError(404, ERROR_CODES.CATEGORY_NOT_FOUND, 'Category not found.'));
    return;
  }

  categoryFollowService
    .unfollowCategory(user, id)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/me/followed-categories */
export function listFollowedCategories(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  categoryFollowService
    .listFollowedCategories(user)
    .then((categories) => {
      sendSuccess(res, { categories });
    })
    .catch(next);
}
