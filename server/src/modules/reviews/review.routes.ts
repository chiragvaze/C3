import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { requirePublishingPermission, requireRole } from '../../middleware/authorize.js';
import { reviewActionRateLimiter } from '../../middleware/rateLimit.js';
import * as reviewController from './review.controller.js';
import * as publishingController from '../publishing/publishing.controller.js';
import { reassignReviewSchema, submitReviewSchema } from './review.validation.js';

/**
 * Review routes mounted at `/api/reviews` (docs/API.md §4).
 *
 * The reviewer workflow itself is restricted to REVIEWER and ADMIN
 * (docs/SECURITY.md §6), and ownership of an individual lock is enforced again
 * inside the service.
 *
 * `GET /:articleId` is deliberately *not* role-gated: an author must be able
 * to read the feedback on their own article, and authors are Students and
 * Teachers. That endpoint restricts access by relationship — author, assigned
 * reviewer, or admin — in the service instead.
 */
export const reviewsRouter: Router = Router();

reviewsRouter.use(requireAuth);

const reviewerOnly = requireRole('REVIEWER', 'ADMIN');

// Fixed segments first, so they are not captured by `/:articleId`.
reviewsRouter.get('/available', reviewerOnly, reviewController.listAvailable);
reviewsRouter.get('/my', reviewerOnly, reviewController.listMine);

/**
 * `GET /api/reviews/nominations` — the reviewer dashboard's "Featured
 * Nominations" section (docs/UI-UX.md §9).
 *
 * Also serves the administrator's featured queue, so both actors in the
 * documented nomination workflow read the same list.
 */
reviewsRouter.get('/nominations', reviewerOnly, publishingController.listNominations);

/**
 * `GET /api/reviews/publishable` — approved and scheduled articles, for a
 * reviewer an administrator has granted publishing permission (and for
 * administrators). Every other reviewer receives 403.
 */
reviewsRouter.get(
  '/publishable',
  requirePublishingPermission,
  publishingController.listPublishable,
);

reviewsRouter.post(
  '/:articleId/claim',
  reviewerOnly,
  reviewActionRateLimiter,
  reviewController.claim,
);
reviewsRouter.post(
  '/:articleId/release',
  reviewerOnly,
  reviewActionRateLimiter,
  reviewController.release,
);

// Author, assigned reviewer or admin — checked in the service (D6).
reviewsRouter.get('/:articleId', reviewController.listForArticle);

reviewsRouter.post(
  '/:articleId',
  reviewerOnly,
  reviewActionRateLimiter,
  validateBody(submitReviewSchema),
  reviewController.submit,
);

/**
 * `POST /api/admin/reviews/:articleId/reassign` (docs/API.md §13).
 *
 * The only administrative route this phase adds; the rest of the admin
 * surface belongs to a later phase.
 */
export const adminReviewsRouter: Router = Router();

adminReviewsRouter.use(requireAuth, requireRole('ADMIN'));

adminReviewsRouter.post(
  '/:articleId/reassign',
  reviewActionRateLimiter,
  validateBody(reassignReviewSchema),
  reviewController.reassign,
);
