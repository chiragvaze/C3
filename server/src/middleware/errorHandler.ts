import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError.js';
import { sendError } from '../utils/apiResponse.js';
import { ERROR_CODES } from '../types/api.types.js';
import { isProduction } from '../config/env.js';
import { logger } from '../utils/logger.js';

/**
 * Central error handler.
 *
 * Known `ApiError`s are returned as-is. Anything else is logged with full
 * internal context and reported to the client as a generic INTERNAL_ERROR, so
 * stack traces and internal messages never reach a caller.
 */
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (error instanceof ApiError) {
    if (error.statusCode >= 500) {
      logger.error(`${req.method} ${req.originalUrl} -> ${error.code}: ${error.message}`);
    } else {
      logger.debug(`${req.method} ${req.originalUrl} -> ${error.code}: ${error.message}`);
    }

    sendError(res, error.statusCode, error.code, error.message, error.fields);
    return;
  }

  const internalMessage = error instanceof Error ? error.message : String(error);
  logger.error(`Unhandled error on ${req.method} ${req.originalUrl}: ${internalMessage}`);
  if (!isProduction && error instanceof Error && error.stack) {
    logger.debug(error.stack);
  }

  sendError(res, 500, ERROR_CODES.INTERNAL_ERROR, 'An unexpected error occurred.');
}
