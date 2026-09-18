/**
 * Shared API contract types.
 *
 * The response envelopes here are defined by `docs/API.md` §1 and must stay
 * identical on the client side (`client/src/types/api.types.ts`).
 */

/**
 * Stable machine-readable error codes.
 *
 * Codes are append-only: never rename or repurpose an existing code, because
 * clients branch on them. See `docs/CODING-RULES.md` §12.
 */
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/** Field-level validation details, keyed by request field path. */
export type ErrorFields = Record<string, string>;

export interface ApiSuccessResponse<TData> {
  success: true;
  data: TData;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    fields?: ErrorFields;
  };
}

export type ApiResponse<TData> = ApiSuccessResponse<TData> | ApiErrorResponse;
