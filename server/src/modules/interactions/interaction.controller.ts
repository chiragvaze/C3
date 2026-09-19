import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as interactionService from './interaction.service.js';
import * as savedService from './saved.service.js';
import { savedListSchema } from './interaction.validation.js';
import type { UserDocument } from '../users/user.model.js';

/**
 * HTTP layer for article interactions (docs/API.md §6, §7).
 *
 * Controllers stay thin (docs/CODING-RULES.md §6): the precondition, the
 * toggle and the counter all live in the service.
 */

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

type ToggleAction = (user: UserDocument, id: string) => Promise<unknown>;

/** Shared plumbing for the four toggles, none of which takes a body. */
function handleToggle(action: ToggleAction, paramName: string, notFound: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = requireUser(req, next);
    if (!user) return;

    const id = idParam(req, paramName);
    if (!id) {
      next(ApiError.notFound(notFound));
      return;
    }

    action(user, id)
      .then((result) => {
        sendSuccess(res, result);
      })
      .catch(next);
  };
}

/** POST /api/articles/:id/like */
export const toggleArticleLike = handleToggle(
  interactionService.toggleArticleLike,
  'id',
  'Article not found.',
);

/** POST /api/articles/:id/repost */
export const toggleRepost = handleToggle(
  interactionService.toggleRepost,
  'id',
  'Article not found.',
);

/** POST /api/articles/:id/bookmark */
export const toggleBookmark = handleToggle(
  interactionService.toggleBookmark,
  'id',
  'Article not found.',
);

/** POST /api/comments/:id/like */
export const toggleCommentLike = handleToggle(
  interactionService.toggleCommentLike,
  'id',
  'Comment not found.',
);

/** GET /api/me/saved */
export function listSaved(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const parsed = savedListSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  savedService
    .listSavedArticles(user, parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}
