import { Router } from 'express';
import { requireAuth } from '../../middleware/authenticate.js';
import * as categoryController from './category.controller.js';
import * as categoryFollowController from './categoryFollow.controller.js';

/**
 * `GET /api/categories` (docs/API.md §9) and category following
 * (docs/API.md §10, Phase 9).
 *
 * The admin create/update/delete routes under `/api/admin/categories` belong
 * to the Admin phase.
 */
export const categoriesRouter: Router = Router();

categoriesRouter.get('/', categoryController.listCategories);

categoriesRouter.post('/:id/follow', requireAuth, categoryFollowController.followCategory);
categoriesRouter.delete('/:id/follow', requireAuth, categoryFollowController.unfollowCategory);
