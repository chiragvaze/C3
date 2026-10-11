import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { optionalAuth, requireAuth } from '../../middleware/authenticate.js';
import { requirePublishingPermission, requireRole } from '../../middleware/authorize.js';
import {
  articleWriteRateLimiter,
  commentRateLimiter,
  engagementRateLimiter,
  publicReadRateLimiter,
  publishingActionRateLimiter,
  reportRateLimiter,
  viewRateLimiter,
} from '../../middleware/rateLimit.js';
import * as articleController from './article.controller.js';
import * as analyticsController from '../analytics/analytics.controller.js';
import * as publishingController from '../publishing/publishing.controller.js';
import * as commentController from '../comments/comment.controller.js';
import * as interactionController from '../interactions/interaction.controller.js';
import * as reportController from '../reports/report.controller.js';
import * as removalRequestController from '../removals/removalRequest.controller.js';
import { createArticleSchema, updateArticleSchema } from './article.validation.js';
import { scheduleArticleSchema, setFeaturedSchema } from '../publishing/publishing.validation.js';
import { createCommentSchema } from '../comments/comment.validation.js';
import { createReportSchema } from '../reports/report.validation.js';
import { createRemovalRequestSchema } from '../removals/removalRequest.validation.js';

/**
 * Article routes mounted at `/api/articles` (docs/API.md §3, §5).
 *
 * Route order matters: `/:slug` is a catch-all, so every fixed segment and
 * every `/:id/...` action must be declared before it.
 */
export const articlesRouter: Router = Router();

/**
 * The public listing (docs/API.md §3).
 *
 * Declared first so the bare path is not captured by `/:slug`. No
 * authentication: published articles are readable by anyone
 * (docs/PRD.md §8).
 */
// `optionalAuth` so a signed-in reader receives their own interaction state
// alongside the public payload; anonymous callers simply get `viewer: null`.
articlesRouter.get(
  '/',
  publicReadRateLimiter,
  optionalAuth,
  articleController.listPublishedArticles,
);

articlesRouter.post(
  '/',
  requireAuth,
  articleWriteRateLimiter,
  validateBody(createArticleSchema),
  articleController.createArticle,
);

// Ordered before `/:slug` so these are not swallowed by it.
articlesRouter.get('/:id/versions', requireAuth, articleController.listVersions);

articlesRouter.post(
  '/:id/versions',
  requireAuth,
  articleWriteRateLimiter,
  articleController.createVersion,
);

// Workflow transitions. No request body: the target state is determined by the
// server from the article's current status, never supplied by the client.
articlesRouter.post(
  '/:id/submit',
  requireAuth,
  articleWriteRateLimiter,
  articleController.submitArticle,
);

articlesRouter.post(
  '/:id/withdraw',
  requireAuth,
  articleWriteRateLimiter,
  articleController.withdrawArticle,
);

/**
 * Publishing (docs/API.md §5).
 *
 * Publish, schedule and cancel-schedule are open to ADMIN and to a REVIEWER
 * an administrator has granted publishing permission (docs/PRD.md §22,
 * docs/SECURITY.md §6.3). Unpublishing stays ADMIN-only: taking published
 * work out of the archive is a moderation decision, not a publishing one.
 * Authors never reach any of these (docs/PRD.md §6.1). The status
 * precondition is re-asserted inside each atomic update, and the service
 * refuses a reviewer acting on their own article.
 *
 * `/:id/schedule/cancel` is declared before `/:id/schedule` so the more
 * specific path wins.
 */
const adminOnly = requireRole('ADMIN');

articlesRouter.post(
  '/:id/schedule/cancel',
  requireAuth,
  requirePublishingPermission,
  publishingActionRateLimiter,
  publishingController.cancelSchedule,
);

articlesRouter.post(
  '/:id/schedule',
  requireAuth,
  requirePublishingPermission,
  publishingActionRateLimiter,
  validateBody(scheduleArticleSchema),
  publishingController.scheduleArticle,
);

articlesRouter.post(
  '/:id/publish',
  requireAuth,
  requirePublishingPermission,
  publishingActionRateLimiter,
  publishingController.publishArticle,
);

articlesRouter.post(
  '/:id/unpublish',
  requireAuth,
  adminOnly,
  publishingActionRateLimiter,
  publishingController.unpublishArticle,
);

/**
 * Featured (docs/API.md §5, docs/PRD.md §21).
 *
 * Open to REVIEWER as well as ADMIN because the documented workflow has two
 * actors. Which half of it the caller performs — nomination or the featured
 * decision itself — is resolved from their role inside the service; a reviewer
 * can never set `isFeatured`.
 */
articlesRouter.patch(
  '/:id/featured',
  requireAuth,
  requireRole('REVIEWER', 'ADMIN'),
  publishingActionRateLimiter,
  validateBody(setFeaturedSchema),
  publishingController.setFeatured,
);

/**
 * Engagement (docs/API.md §6, §7).
 *
 * Login is required for every one of these (docs/USER-FLOWS.md §1). Each
 * toggle takes no body: whether the call creates or removes the interaction is
 * derived from what is stored, never from the request.
 *
 * Likes, reposts and bookmarks share `engagementRateLimiter`: idempotent
 * toggles cannot corrupt state, but each is still a write, so Phase 13 puts a
 * ceiling far above human clicking speed under them.
 */
articlesRouter.get(
  '/:id/comments',
  publicReadRateLimiter,
  optionalAuth,
  commentController.listComments,
);

articlesRouter.post(
  '/:id/comments',
  requireAuth,
  commentRateLimiter,
  validateBody(createCommentSchema),
  commentController.createComment,
);

articlesRouter.post(
  '/:id/like',
  requireAuth,
  engagementRateLimiter,
  interactionController.toggleArticleLike,
);
articlesRouter.post(
  '/:id/repost',
  requireAuth,
  engagementRateLimiter,
  interactionController.toggleRepost,
);
articlesRouter.post(
  '/:id/bookmark',
  requireAuth,
  engagementRateLimiter,
  interactionController.toggleBookmark,
);

/**
 * View tracking (docs/API.md §7, Phase 10).
 *
 * `optionalAuth`, not `requireAuth`: anonymous readers are most of the
 * audience for a published article (docs/PRD.md §8), and their views count.
 * The response never includes the article's view count — that number is not
 * public (docs/PRD.md §4, §28).
 */
articlesRouter.post('/:id/view', viewRateLimiter, optionalAuth, analyticsController.recordView);

articlesRouter.post(
  '/:id/report',
  requireAuth,
  reportRateLimiter,
  validateBody(createReportSchema),
  reportController.reportArticle,
);

/**
 * Removal requests (docs/API.md §12, docs/PRD.md §27, Phase 11).
 *
 * Author-only, enforced in the service. Shares `reportRateLimiter`: like
 * reporting, this is a user-initiated submission into a moderation queue, and
 * `docs/SECURITY.md` §11 names no separate ceiling for it.
 */
articlesRouter.post(
  '/:id/removal-request',
  requireAuth,
  reportRateLimiter,
  validateBody(createRemovalRequestSchema),
  removalRequestController.createRemovalRequest,
);

articlesRouter.patch(
  '/:id',
  requireAuth,
  articleWriteRateLimiter,
  validateBody(updateArticleSchema),
  articleController.updateArticle,
);

// Shares the article-write ceiling: deletion is a write, and leaving the one
// destructive article endpoint as the only unlimited one made no sense.
articlesRouter.delete(
  '/:id',
  requireAuth,
  articleWriteRateLimiter,
  articleController.deleteArticle,
);

// Published articles are public; unpublished ones resolve only for their
// author or an administrator, hence optional rather than required
// authentication.
articlesRouter.get(
  '/:slug',
  publicReadRateLimiter,
  optionalAuth,
  articleController.getArticleBySlug,
);
