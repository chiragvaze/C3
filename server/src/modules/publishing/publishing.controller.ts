import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as publishingService from './publishing.service.js';
import {
  adminArticleListSchema,
  publishableListSchema,
  publishingListSchema,
  type ScheduleArticleInput,
  type SetFeaturedInput,
} from './publishing.validation.js';
import type { UserDocument } from '../users/user.model.js';

/**
 * HTTP layer for publishing (docs/API.md §5).
 *
 * Controllers stay thin (docs/CODING-RULES.md §6): every rule, including which
 * statuses may be published and what a reviewer may do, lives in the service.
 */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

/** Reject a malformed id before it reaches a query (docs/SECURITY.md §16). */
function articleIdParam(req: Request): string | null {
  const id = req.params['id'];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

type ArticleAction = (
  user: UserDocument,
  articleId: string,
) => Promise<publishingService.AdminArticleListResult['articles'][number]>;

/** Shared plumbing for the four no-body transitions. */
function handleArticleAction(action: ArticleAction) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = requireUser(req, next);
    if (!user) return;

    const id = articleIdParam(req);
    if (!id) {
      next(ApiError.notFound('Article not found.'));
      return;
    }

    action(user, id)
      .then((article) => {
        sendSuccess(res, { article });
      })
      .catch(next);
  };
}

/** POST /api/articles/:id/publish */
export const publishArticle = handleArticleAction(publishingService.publishArticle);

/** POST /api/articles/:id/unpublish */
export const unpublishArticle = handleArticleAction(publishingService.unpublishArticle);

/** POST /api/articles/:id/schedule/cancel */
export const cancelSchedule = handleArticleAction(publishingService.cancelSchedule);

/** POST /api/articles/:id/schedule */
export function scheduleArticle(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  publishingService
    .scheduleArticle(user, id, req.body as ScheduleArticleInput)
    .then((article) => {
      sendSuccess(res, { article });
    })
    .catch(next);
}

/** PATCH /api/articles/:id/featured */
export function setFeatured(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  publishingService
    .setFeatured(user, id, req.body as SetFeaturedInput)
    .then((article) => {
      sendSuccess(res, { article });
    })
    .catch(next);
}

/** GET /api/admin/articles */
export function listAdminArticles(req: Request, res: Response, next: NextFunction): void {
  const parsed = adminArticleListSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  publishingService
    .listAdminArticles(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/reviews/publishable */
export function listPublishable(req: Request, res: Response, next: NextFunction): void {
  const parsed = publishableListSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  publishingService
    .listPublishable(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** GET /api/reviews/nominations */
export function listNominations(req: Request, res: Response, next: NextFunction): void {
  const parsed = publishingListSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  publishingService
    .listPendingNominations(parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}
