import type { Response } from 'express';
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  ErrorCode,
  ErrorFields,
} from '../types/api.types.js';

/** Send the documented success envelope: `{ success: true, data: ... }`. */
export function sendSuccess<TData>(res: Response, data: TData, statusCode = 200): Response {
  const body: ApiSuccessResponse<TData> = { success: true, data };
  return res.status(statusCode).json(body);
}

/** Send the documented error envelope: `{ success: false, error: { ... } }`. */
export function sendError(
  res: Response,
  statusCode: number,
  code: ErrorCode,
  message: string,
  fields?: ErrorFields,
): Response {
  const body: ApiErrorResponse = {
    success: false,
    error: fields ? { code, message, fields } : { code, message },
  };
  return res.status(statusCode).json(body);
}
