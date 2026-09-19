import { Router } from 'express';
import * as categoryController from './category.controller.js';

/**
 * `GET /api/categories` (docs/API.md §9).
 *
 * The admin create/update/delete routes under `/api/admin/categories` belong
 * to the Admin phase.
 */
export const categoriesRouter: Router = Router();

categoriesRouter.get('/', categoryController.listCategories);
