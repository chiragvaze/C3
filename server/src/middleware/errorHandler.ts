import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError.js';
import { sendError } from '../utils/apiResponse.js';
import { ERROR_CODES } from '../types/api.types.js';
import { isProduction } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { requestTag } from './requestId.js';

/**
 * Errors thrown by `express.json` before any route runs.
 *
 * These are the caller's fault, not the server's, and reporting them as 500
 * was both wrong and noisy: an oversized body is a 413 and unparseable JSON is
 * a 400. The check is deliberately narrow — it reads the two properties
 * body-parser sets and nothing else, and the message it sends is our own, so
 * no parser internals reach the client (docs/SECURITY.md §1).
 */
function bodyParserFailure(error: unknown): { status: number; message: string } | null {
  if (typeof error !== 'object' || error === null) return null;

  const candidate = error as { type?: unknown; status?: unknown };
  if (typeof candidate.type !== 'string' || typeof candidate.status !== 'number') return null;

  if (candidate.type === 'entity.too.large') {
    return { status: 413, message: 'The request body is too large.' };
  }

  if (candidate.type.startsWith('entity.parse') || candidate.type === 'entity.verify.failed') {
    return { status: 400, message: 'The request body could not be read as JSON.' };
  }

  return null;
}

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
      logger.error(
        `${requestTag(req)}${req.method} ${req.originalUrl} -> ${error.code}: ${error.message}`,
      );
    } else {
      logger.debug(
        `${requestTag(req)}${req.method} ${req.originalUrl} -> ${error.code}: ${error.message}`,
      );
    }

    sendError(res, error.statusCode, error.code, error.message, error.fields);
    return;
  }

  const malformedBody = bodyParserFailure(error);
  if (malformedBody) {
    logger.debug(
      `${requestTag(req)}${req.method} ${req.originalUrl} -> rejected body: ${malformedBody.status}`,
    );
    sendError(res, malformedBody.status, ERROR_CODES.VALIDATION_ERROR, malformedBody.message);
    return;
  }

  const internalMessage = error instanceof Error ? error.message : String(error);
  logger.error(
    `${requestTag(req)}Unhandled error on ${req.method} ${req.originalUrl}: ${internalMessage}`,
  );
  if (!isProduction && error instanceof Error && error.stack) {
    logger.debug(error.stack);
  }

  sendError(res, 500, ERROR_CODES.INTERNAL_ERROR, 'An unexpected error occurred.');
}
