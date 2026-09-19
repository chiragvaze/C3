import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as commentService from './comment.service.js';
import { listCommentsSchema } from './comment.validation.js';
import type { CreateCommentInput, UpdateCommentInput } from './comment.validation.js';
import type { UserDocument } from '../users/user.model.js';

/** HTTP layer for comments (docs/API.md §6). Controllers stay thin. */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

function idParam(req: Request, name: string): string | null {
  const id = req.params[name];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

/**
 * GET /api/articles/:id/comments
 *
 * Mounted behind `optionalAuth`: anyone may read the discussion on a published
 * article, and a signed-in reader additionally gets their own like state.
 */
export function listComments(req: Request, res: Response, next: NextFunction): void {
  const id = idParam(req, 'id');
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  const parsed = listCommentsSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  commentService
    .listComments(id, req.user, parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** POST /api/articles/:id/comments */
export function createComment(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = idParam(req, 'id');
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  commentService
    .createComment(user, id, req.body as CreateCommentInput)
    .then((comment) => {
      sendSuccess(res, { comment }, 201);
    })
    .catch(next);
}

/** PATCH /api/comments/:id */
export function updateComment(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = idParam(req, 'id');
  if (!id) {
    next(ApiError.notFound('Comment not found.'));
    return;
  }

  commentService
    .updateComment(user, id, req.body as UpdateCommentInput)
    .then((comment) => {
      sendSuccess(res, { comment });
    })
    .catch(next);
}

/** DELETE /api/comments/:id */
export function deleteComment(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = idParam(req, 'id');
  if (!id) {
    next(ApiError.notFound('Comment not found.'));
    return;
  }

  commentService
    .deleteComment(user, id)
    .then(() => {
      sendSuccess(res, { message: 'Comment removed.' });
    })
    .catch(next);
}
