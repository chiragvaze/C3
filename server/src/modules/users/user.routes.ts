import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { optionalAuth, requireAuth } from '../../middleware/authenticate.js';
import { profileUpdateRateLimiter, usernameChangeRateLimiter } from '../../middleware/rateLimit.js';
import { publicReadRateLimiter, searchRateLimiter } from '../../middleware/rateLimit.js';
import * as userController from './user.controller.js';
import * as articleController from '../articles/article.controller.js';
import * as interactionController from '../interactions/interaction.controller.js';
import * as discoveryController from '../discovery/discovery.controller.js';
import * as categoryFollowController from '../categories/categoryFollow.controller.js';
import * as analyticsController from '../analytics/analytics.controller.js';
import { updateProfileSchema, updateUsernameSchema } from './user.validation.js';

/**
 * Public user routes, mounted at `/api/users` (docs/API.md §8).
 */
export const usersRouter: Router = Router();

/**
 * `GET /api/users/search` (docs/API.md §8, docs/PRD.md §11, Phase 9 decision
 * BD-8). Declared before `/:username` so the literal path is not captured by
 * it.
 */
usersRouter.get('/search', publicReadRateLimiter, searchRateLimiter, userController.searchUsers);

// `optionalAuth`: the profile is public, but a signed-in visitor also receives
// their own interaction state on the articles shown here.
usersRouter.get('/:username', optionalAuth, userController.getPublicProfile);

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

/**
 * Saved Articles (docs/API.md §8, docs/PRD.md §24).
 *
 * Private: the owner comes from the session, so there is no request shape that
 * asks for another user's saved list.
 */
meRouter.get('/saved', requireAuth, interactionController.listSaved);

/** Category following (docs/API.md §10, Phase 9 decision BD-1). */
meRouter.get('/followed-categories', requireAuth, categoryFollowController.listFollowedCategories);

/** The personalized feed (docs/API.md §15, Phase 9 decision BD-7). */
meRouter.get('/feed', requireAuth, discoveryController.feed);

/**
 * The author's own analytics (docs/API.md §8, docs/PRD.md §32.1, Phase 10).
 *
 * Private: the owner comes from the session, so there is no request shape
 * that asks for another author's figures.
 */
meRouter.get('/analytics', requireAuth, analyticsController.getOwnAnalytics);
