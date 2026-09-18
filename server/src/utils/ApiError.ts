import { ERROR_CODES, type ErrorCode, type ErrorFields } from '../types/api.types.js';

/**
 * An error that is safe to surface to the client.
 *
 * Anything thrown that is *not* an `ApiError` is treated as unexpected by the
 * central error handler and reported as a generic INTERNAL_ERROR, so internal
 * details never leak.
 */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly fields: ErrorFields | undefined;

  constructor(statusCode: number, code: ErrorCode, message: string, fields?: ErrorFields) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
    Error.captureStackTrace(this, ApiError);
  }

  static notFound(message = 'Resource not found.'): ApiError {
    return new ApiError(404, ERROR_CODES.NOT_FOUND, message);
  }

  static validation(message = 'Invalid request.', fields?: ErrorFields): ApiError {
    return new ApiError(400, ERROR_CODES.VALIDATION_ERROR, message, fields);
  }

  static unauthorized(
    message = 'Authentication is required.',
    code: ErrorCode = ERROR_CODES.AUTH_REQUIRED,
  ): ApiError {
    return new ApiError(401, code, message);
  }

  static forbidden(
    message = 'You do not have permission to perform this action.',
    code: ErrorCode = ERROR_CODES.FORBIDDEN,
  ): ApiError {
    return new ApiError(403, code, message);
  }

  static conflict(message = 'The resource already exists.', fields?: ErrorFields): ApiError {
    return new ApiError(409, ERROR_CODES.CONFLICT, message, fields);
  }

  static serviceUnavailable(message = 'Service temporarily unavailable.'): ApiError {
    return new ApiError(503, ERROR_CODES.SERVICE_UNAVAILABLE, message);
  }

  static internal(message = 'An unexpected error occurred.'): ApiError {
    return new ApiError(500, ERROR_CODES.INTERNAL_ERROR, message);
  }
}
