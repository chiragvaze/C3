import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { ERROR_CODES } from '../../types/api.types.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as userService from './user.service.js';
import { usernameLookupSchema } from './username.validation.js';
import { searchUsersSchema } from './user.validation.js';
import type { UpdateProfileInput, UpdateUsernameInput } from './user.validation.js';

/**
 * HTTP layer for profiles. Controllers stay thin
 * (docs/CODING-RULES.md §6) — all rules live in the service.
 */

/** GET /api/users/:username — public. */
export function getPublicProfile(req: Request, res: Response, next: NextFunction): void {
  const parsed = usernameLookupSchema.safeParse(req.params['username']);

  if (!parsed.success) {
    // A malformed username is simply not a profile, not a validation failure.
    next(ApiError.notFound('No profile found for that username.'));
    return;
  }

  userService
    // `req.user` is present only behind `optionalAuth`; a signed-in visitor
    // gets their own interaction state on the profile's articles.
    .getPublicProfile(parsed.data, req.user)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/users/search — public (docs/API.md §8, Phase 9). */
export function searchUsers(req: Request, res: Response, next: NextFunction): void {
  const parsed = searchUsersSchema.safeParse(req.query);

  if (!parsed.success) {
    const isSearchIssue = parsed.error.issues.some((issue) => issue.path.join('.') === 'q');
    next(
      isSearchIssue
        ? new ApiError(
            400,
            ERROR_CODES.SEARCH_QUERY_INVALID,
            'Search text must be between 2 and 100 characters.',
          )
        : ApiError.validation('Invalid query parameters.'),
    );
    return;
  }

  userService
    .searchUsers(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** PATCH /api/me/profile */
export function updateOwnProfile(req: Request, res: Response, next: NextFunction): void {
  let user;
  try {
    user = getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return;
  }

  userService
    .updateOwnProfile(user, req.body as UpdateProfileInput)
    .then((updated) => {
      sendSuccess(res, { user: updated });
    })
    .catch(next);
}

/** PATCH /api/me/username */
export function updateOwnUsername(req: Request, res: Response, next: NextFunction): void {
  let user;
  try {
    user = getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return;
  }

  userService
    .changeOwnUsername(user, req.body as UpdateUsernameInput)
    .then((updated) => {
      sendSuccess(res, { user: updated });
    })
    .catch(next);
}
