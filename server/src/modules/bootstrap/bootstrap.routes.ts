import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import { adminBootstrapRateLimiter } from '../../middleware/rateLimit.js';
import * as bootstrapController from './bootstrap.controller.js';
import { adminBootstrapSchema } from './bootstrap.validation.js';

/**
 * `POST /api/bootstrap/admin` — one-time production Admin bootstrap
 * (docs/API.md §2.1, docs/SECURITY.md §6.1).
 *
 * Order matters: the closed check comes first so a closed bootstrap is a plain
 * 404 even to an anonymous caller; the limiter follows authentication so it
 * counts attempts per account rather than per (shared) proxy address.
 */
export const bootstrapRouter: Router = Router();

bootstrapRouter.post(
  '/admin',
  bootstrapController.requireBootstrapEnabled,
  requireAuth,
  adminBootstrapRateLimiter,
  validateBody(adminBootstrapSchema),
  bootstrapController.bootstrapAdmin,
);
