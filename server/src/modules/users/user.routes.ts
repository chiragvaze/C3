import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { profileUpdateRateLimiter, usernameChangeRateLimiter } from '../../middleware/rateLimit.js';
import * as userController from './user.controller.js';
import * as articleController from '../articles/article.controller.js';
import { updateProfileSchema, updateUsernameSchema } from './user.validation.js';

/**
 * Public user routes, mounted at `/api/users` (docs/API.md §8).
 *
 * `GET /api/users/search` is part of Discovery and is not implemented here.
 */
export const usersRouter: Router = Router();

usersRouter.get('/:username', userController.getPublicProfile);

/**
 * Self-service routes, mounted at `/api/me`.
 *
 * Every route resolves the target user from the session, so no route takes a
 * user id from the client.
 */
export const meRouter: Router = Router();

// No `GET /profile` here: retrieving your own account is already
// `GET /api/auth/me` (docs/API.md §2), and API.md §8 defines no such route.

meRouter.patch(
  '/profile',
  requireAuth,
  profileUpdateRateLimiter,
  validateBody(updateProfileSchema),
  userController.updateOwnProfile,
);

meRouter.patch(
  '/username',
  requireAuth,
  usernameChangeRateLimiter,
  validateBody(updateUsernameSchema),
  userController.updateOwnUsername,
);

// The author dashboard's article list (docs/API.md §3). It lives under `/me`
// because the documented path is `GET /api/me/articles`.
meRouter.get('/articles', requireAuth, articleController.listMyArticles);
