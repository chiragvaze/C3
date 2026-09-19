import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { ApiError } from '../../utils/ApiError.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import * as articleService from './article.service.js';
import { listMyArticlesSchema, publicArticleListSchema } from './article.validation.js';
import type { CreateArticleInput, UpdateArticleInput } from './article.validation.js';
import type { UserDocument } from '../users/user.model.js';

/**
 * HTTP layer for articles. Controllers stay thin
 * (docs/CODING-RULES.md §6) — every rule lives in the service.
 */

function requireUser(req: Request, next: NextFunction): UserDocument | null {
  try {
    return getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return null;
  }
}

/** Reject a malformed id before it reaches a query. */
function articleIdParam(req: Request): string | null {
  const id = req.params['id'];
  return typeof id === 'string' && articleService.isValidObjectId(id) ? id : null;
}

/** POST /api/articles */
export function createArticle(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  articleService
    .createDraft(user, req.body as CreateArticleInput)
    .then((article) => {
      sendSuccess(res, { article }, 201);
    })
    .catch(next);
}

/** PATCH /api/articles/:id */
export function updateArticle(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  articleService
    .updateDraft(user, id, req.body as UpdateArticleInput)
    .then((article) => {
      sendSuccess(res, { article });
    })
    .catch(next);
}

/** DELETE /api/articles/:id */
export function deleteArticle(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  articleService
    .deleteDraft(user, id)
    .then(() => {
      sendSuccess(res, { message: 'Draft deleted.' });
    })
    .catch(next);
}

/** GET /api/me/articles */
export function listMyArticles(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const parsed = listMyArticlesSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  articleService
    .listOwnArticles(user, parsed.data)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/**
 * GET /api/articles/:slug
 *
 * Mounted behind `optionalAuth`: a published article is public, while an
 * unpublished one resolves only for its author or an administrator. The
 * `editorial` half of the payload is present only for those callers.
 */
export function getArticleBySlug(req: Request, res: Response, next: NextFunction): void {
  const slug = req.params['slug'];
  if (typeof slug !== 'string' || slug.length === 0 || slug.length > 240) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  articleService
    .getArticleBySlug(slug, req.user)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/**
 * GET /api/articles
 *
 * The public listing. Anonymous-accessible and published-only
 * (docs/API.md §3).
 */
export function listPublishedArticles(req: Request, res: Response, next: NextFunction): void {
  const parsed = publicArticleListSchema.safeParse(req.query);
  if (!parsed.success) {
    next(ApiError.validation('Invalid query parameters.'));
    return;
  }

  articleService
    .listPublishedArticles(parsed.data, req.user)
    .then((result) => {
      sendSuccess(res, result);
    })
    .catch(next);
}

/** POST /api/articles/:id/submit */
export function submitArticle(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  articleService
    .submitArticle(user, id)
    .then((article) => {
      sendSuccess(res, { article });
    })
    .catch(next);
}

/** POST /api/articles/:id/withdraw */
export function withdrawArticle(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  articleService
    .withdrawArticle(user, id)
    .then((article) => {
      sendSuccess(res, { article });
    })
    .catch(next);
}

/** POST /api/articles/:id/versions */
export function createVersion(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  articleService
    .createNextVersion(user, id)
    .then((version) => {
      sendSuccess(res, { version }, 201);
    })
    .catch(next);
}

/** GET /api/articles/:id/versions */
export function listVersions(req: Request, res: Response, next: NextFunction): void {
  const user = requireUser(req, next);
  if (!user) return;

  const id = articleIdParam(req);
  if (!id) {
    next(ApiError.notFound('Article not found.'));
    return;
  }

  articleService
    .listVersions(user, id)
    .then((versions) => {
      sendSuccess(res, { versions });
    })
    .catch(next);
}
