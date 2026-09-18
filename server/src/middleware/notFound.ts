import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError.js';

/**
 * Terminal middleware for unmatched routes. Hands off to the central error
 * handler so unknown paths use the same response envelope as everything else.
 */
export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found.`));
}
