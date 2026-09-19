import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import { toTagDto } from '../articles/article.dto.js';
import * as tagService from './tag.service.js';
import type { CreateTagInput } from '../articles/article.validation.js';

/** GET /api/tags — public. */
export function listTags(_req: Request, res: Response, next: NextFunction): void {
  tagService
    .listTags()
    .then((tags) => {
      sendSuccess(res, { tags: tags.map(toTagDto) });
    })
    .catch(next);
}

/**
 * POST /api/tags — authenticated.
 *
 * Authors may create tags while writing (docs/PRD.md §13). Returns the
 * existing tag when the normalised name already exists, so the endpoint is
 * idempotent rather than a duplicate factory.
 */
export function createTag(req: Request, res: Response, next: NextFunction): void {
  let user;
  try {
    user = getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return;
  }

  const { name } = req.body as CreateTagInput;

  tagService
    .findOrCreateTag(name, user._id)
    .then((tag) => {
      sendSuccess(res, { tag: toTagDto(tag) }, 201);
    })
    .catch(next);
}
