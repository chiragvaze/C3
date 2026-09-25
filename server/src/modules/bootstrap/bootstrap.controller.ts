import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse.js';
import { getAuthenticatedUser } from '../../middleware/authenticate.js';
import { notFound } from '../../middleware/notFound.js';
import { toSelfUser } from '../users/user.dto.js';
import * as bootstrapService from './bootstrap.service.js';
import type { AdminBootstrapInput } from './bootstrap.validation.js';

/**
 * Closed unless production and both bootstrap variables are set — answered
 * exactly as an unknown route is, so a closed bootstrap reveals nothing.
 */
export function requireBootstrapEnabled(req: Request, res: Response, next: NextFunction): void {
  if (bootstrapService.adminBootstrapConfig().enabled) {
    next();
    return;
  }
  notFound(req, res, next);
}

/** POST /api/bootstrap/admin */
export function bootstrapAdmin(req: Request, res: Response, next: NextFunction): void {
  let user;
  try {
    user = getAuthenticatedUser(req);
  } catch (error) {
    next(error);
    return;
  }

  const { token } = req.body as AdminBootstrapInput;

  bootstrapService
    .bootstrapAdmin(user, token)
    .then((result) => {
      sendSuccess(res, { user: toSelfUser(result.user), alreadyAdmin: result.alreadyAdmin });
    })
    .catch(next);
}
