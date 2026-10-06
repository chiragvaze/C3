import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { clearAuthCookie, setAuthCookie } from '../../utils/cookies.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import { toSelfUser } from '../users/user.dto.js';
import * as authService from './auth.service.js';
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from './auth.validation.js';

/**
 * HTTP layer for authentication.
 *
 * Controllers stay thin (docs/CODING-RULES.md §6): they translate between the
 * request/response and the service, and own cookie handling. No business rule
 * lives here.
 *
 * The session token is only ever written to an HTTP-only cookie — it is never
 * included in a response body.
 */

export function register(req: Request, res: Response, next: NextFunction): void {
  authService
    .registerUser(req.body as RegisterInput)
    .then((result) => {
      sendSuccess(
        res,
        {
          user: result.user,
          requiresAdminApproval: result.requiresAdminApproval,
          message: result.requiresAdminApproval
            ? 'Check your college email to verify your address. An administrator will then review your teacher account.'
            : 'Check your college email to verify your address.',
        },
        201,
      );
    })
    .catch(next);
}

export function verifyEmail(req: Request, res: Response, next: NextFunction): void {
  authService
    .verifyEmail(req.body as VerifyEmailInput)
    .then((result) => {
      sendSuccess(res, {
        canLogIn: result.canLogIn,
        requiresAdminApproval: result.requiresAdminApproval,
        message: result.requiresAdminApproval
          ? 'Email verified. An administrator will review your teacher account before you can sign in.'
          : 'Email verified. You can now sign in.',
      });
    })
    .catch(next);
}

export function login(req: Request, res: Response, next: NextFunction): void {
  authService
    .loginUser(req.body as LoginInput)
    .then((result) => {
      setAuthCookie(res, result.token, result.sessionKind);
      sendSuccess(res, { user: result.user });
    })
    .catch(next);
}

export function logout(_req: Request, res: Response): void {
  // Always succeeds, with or without an active session.
  clearAuthCookie(res);
  sendSuccess(res, { message: 'Signed out.' });
}

export function forgotPassword(req: Request, res: Response, next: NextFunction): void {
  authService
    .requestPasswordReset(req.body as ForgotPasswordInput)
    .then(() => {
      // Identical response whether or not the address is registered
      // (docs/SECURITY.md §4).
      sendSuccess(res, {
        // "Will email", not "has been sent": with the job queue the link is
        // only queued at this point, and even inline delivery can fail
        // without the response revealing it (docs/SECURITY.md §4).
        message: 'If an account exists for that address, we will email it a password reset link.',
      });
    })
    .catch(next);
}

export function resetPassword(req: Request, res: Response, next: NextFunction): void {
  authService
    .resetPassword(req.body as ResetPasswordInput)
    .then(() => {
      // Force a fresh sign-in with the new password.
      clearAuthCookie(res);
      sendSuccess(res, { message: 'Your password has been updated. You can now sign in.' });
    })
    .catch(next);
}

export function me(req: Request, res: Response, next: NextFunction): void {
  try {
    const user = getAuthenticatedUser(req);
    sendSuccess(res, { user: toSelfUser(user) });
  } catch (error) {
    next(error);
  }
}
