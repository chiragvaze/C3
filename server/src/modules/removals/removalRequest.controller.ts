import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as removalRequestService from './removalRequest.service.js';
import {
  listRemovalRequestsQuerySchema,
  type CreateRemovalRequestInput,
  type ResolveRemovalRequestInput,
} from './removalRequest.validation.js';
import type { UserDocument } from '../users/user.model.js';

/** HTTP layer for removal requests (docs/API.md §12). */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

function idParam(req: Request, key = 'id'): string | null {
  const id = req.params[key];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

/** POST /api/articles/:id/removal-request */
export function createRemovalRequest(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const articleId = idParam(req);
  if (!articleId) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  removalRequestService
    .createRemovalRequest(user, articleId, req.body as CreateRemovalRequestInput)
    .then(({ request, created }) => {
      sendSuccess(res, { request }, created ? 201 : 200);
    })
    .catch(next);
}

/** GET /api/admin/removal-requests */
export function listRemovalRequests(req: Request, res: Response, next: NextFunction): void {
  const parsed = listRemovalRequestsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  removalRequestService
    .listRemovalRequestsForAdmin(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** PATCH /api/admin/removal-requests/:id */
export function resolveRemovalRequest(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = idParam(req);
  if (!id) {
    next(ApiError.notFound('Removal request not found.'));
    return;
  }

  removalRequestService
    .resolveRemovalRequest(user, id, req.body as ResolveRemovalRequestInput)
    .then((request) => {
      sendSuccess(res, { request });
    })
    .catch(next);
}
