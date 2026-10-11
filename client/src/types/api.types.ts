/**
 * Client-side mirror of the API response envelopes defined in `docs/API.md` §1.
 *
 * Keep this in sync with `server/src/types/api.types.ts`. These are transport
 * shapes only — business rules live on the server (docs/CLAUDE.md §7).
 */

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'AUTH_REQUIRED'
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_EMAIL_NOT_VERIFIED'
  | 'AUTH_TEACHER_PENDING_APPROVAL'
  | 'AUTH_TEACHER_REJECTED'
  | 'AUTH_ACCOUNT_ARCHIVED'
  | 'AUTH_EMAIL_DOMAIN_NOT_ALLOWED'
  | 'TOKEN_INVALID_OR_EXPIRED'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'ARTICLE_NOT_FOUND'
  | 'ARTICLE_INVALID_STATE'
  | 'ARTICLE_ALREADY_CLAIMED'
  | 'REVIEW_LOCK_EXPIRED'
  // Publishing (docs/API.md §5).
  | 'ARTICLE_NOT_APPROVED'
  | 'ARTICLE_ALREADY_PUBLISHED'
  | 'ARTICLE_NOT_PUBLISHED'
  | 'ARTICLE_NOT_SCHEDULED'
  | 'SCHEDULE_TIME_INVALID'
  // Engagement (docs/API.md §6, §7).
  | 'ARTICLE_NOT_INTERACTABLE'
  | 'COMMENT_NOT_FOUND'
  | 'COMMENT_DELETED'
  // Discovery (docs/API.md §15).
  | 'SEARCH_QUERY_INVALID'
  | 'CATEGORY_NOT_FOUND'
  | 'MEDIA_UNSUPPORTED_TYPE'
  | 'MEDIA_TOO_LARGE'
  | 'MEDIA_UPLOADS_DISABLED'
  | 'MEDIA_STORAGE_FAILED'
  // Returned by the client itself when the API could not be reached at all.
  | 'NETWORK_ERROR';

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
