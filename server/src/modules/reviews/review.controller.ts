import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as reviewService from './review.service.js';
import type { ReassignReviewInput, SubmitReviewInput } from './review.validation.js';
import type { UserDocument } from '../users/user.model.js';

/** HTTP layer for reviews. Controllers stay thin (docs/CODING-RULES.md §6). */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

function articleIdParam(req: Request): string | null {
  const id = req.params['articleId'];
  return typeof id === 'string' && Types.ObjectId.isValid(id) ? id : null;
}

/** GET /api/reviews/available */
export function listAvailable(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  reviewService
    .listAvailable(user)
    .then((articles) => {
      sendSuccess(res, { articles });
    })
    .catch(next);
}

/** GET /api/reviews/my */
export function listMine(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  reviewService
    .listMyReviews(user)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** POST /api/reviews/:articleId/claim */
export function claim(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  reviewService
    .claimArticle(user, id)
    .then((article) => {
      sendSuccess(res, { article });
    })
    .catch(next);
}

/** POST /api/reviews/:articleId/release */
export function release(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  reviewService
    .releaseClaim(user, id)
    .then(() => {
      sendSuccess(res, { message: 'Review lock released.' });
    })
    .catch(next);
}

/** GET /api/reviews/:articleId */
export function listForArticle(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  reviewService
    .listArticleReviews(user, id)
    .then((reviews) => {
      sendSuccess(res, { reviews });
    })
    .catch(next);
}

/** POST /api/reviews/:articleId */
export function submit(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  reviewService
    .submitReview(user, id, req.body as SubmitReviewInput)
    .then((review) => {
      sendSuccess(res, { review }, 201);
    })
    .catch(next);
}

/** POST /api/admin/reviews/:articleId/reassign */
export function reassign(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  reviewService
    .reassignReview(user, id, req.body as ReassignReviewInput)
    .then((article) => {
      sendSuccess(res, { article });
    })
    .catch(next);
}
