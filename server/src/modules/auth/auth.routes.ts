import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/authenticate.js';
import {
  loginAccountRateLimiter,
  loginRateLimiter,
  passwordResetRateLimiter,
  registerRateLimiter,
  tokenSubmissionRateLimiter,
} from '../../middleware/rateLimit.js';
import * as authController from './auth.controller.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from './auth.validation.js';

/**
 * Authentication routes, exactly as specified in `docs/API.md` §2.
 * No additional endpoints are exposed.
 */
export const authRouter: Router = Router();

authRouter.post(
  '/register',
  registerRateLimiter,
  validateBody(registerSchema),
  authController.register,
);

authRouter.post(
  '/verify-email',
  tokenSubmissionRateLimiter,
  validateBody(verifyEmailSchema),
  authController.verifyEmail,
);

/**
 * Two limiters, because the two attacks have different shapes: one caller
 * trying many accounts is bounded by IP, one account tried from many callers
 * is bounded by address (docs/SECURITY.md §11).
 */
authRouter.post(
  '/login',
  loginRateLimiter,
  loginAccountRateLimiter,
  validateBody(loginSchema),
  authController.login,
);

authRouter.post('/logout', authController.logout);

authRouter.post(
  '/forgot-password',
  passwordResetRateLimiter,
  validateBody(forgotPasswordSchema),
  authController.forgotPassword,
);

authRouter.post(
  '/reset-password',
  tokenSubmissionRateLimiter,
  validateBody(resetPasswordSchema),
  authController.resetPassword,
);

authRouter.get('/me', requireAuth, authController.me);
