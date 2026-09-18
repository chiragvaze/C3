import { Router } from 'express';
import { healthRouter } from '../modules/health/health.routes.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { meRouter, usersRouter } from '../modules/users/user.routes.js';

/**
 * Root router for the `/api` base path (`docs/API.md`).
 *
 * Feature routers are mounted here as their phases are implemented.
 */
export const apiRouter: Router = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/me', meRouter);
