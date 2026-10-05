import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import * as categoryService from './category.service.js';

/** GET /api/categories — public. */
export function listCategories(_req: Request, res: Response, next: NextFunction): void {
  categoryService
    .listPublicCategories()
    .then((categories) => {
      sendSuccess(res, { categories });
    })
    .catch(next);
}
