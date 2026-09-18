import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { ApiError } from '../utils/ApiError.js';
import type { ErrorFields } from '../types/api.types.js';

/**
 * Schema validation at the API boundary (docs/CODING-RULES.md §7).
 *
 * The parsed result replaces `req.body`, so downstream code only ever sees
 * values the schema declared — unknown keys never reach a service.
 */
export function validateBody<TSchema extends ZodType>(schema: TSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const fields: ErrorFields = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || 'body';
        // Keep the first message per field; it is the most specific.
        fields[key] ??= issue.message;
      }
      next(ApiError.validation('Please correct the highlighted fields.', fields));
      return;
    }

    req.body = result.data;
    next();
  };
}
