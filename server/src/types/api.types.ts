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

  // --- Phase 1: authentication -------------------------------------------
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_EMAIL_NOT_VERIFIED: 'AUTH_EMAIL_NOT_VERIFIED',
  AUTH_TEACHER_PENDING_APPROVAL: 'AUTH_TEACHER_PENDING_APPROVAL',
  AUTH_TEACHER_REJECTED: 'AUTH_TEACHER_REJECTED',
  AUTH_ACCOUNT_ARCHIVED: 'AUTH_ACCOUNT_ARCHIVED',
  AUTH_EMAIL_DOMAIN_NOT_ALLOWED: 'AUTH_EMAIL_DOMAIN_NOT_ALLOWED',
  TOKEN_INVALID_OR_EXPIRED: 'TOKEN_INVALID_OR_EXPIRED',
  FORBIDDEN: 'FORBIDDEN',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',

  // --- Phase 3: article editor -------------------------------------------
  ARTICLE_NOT_FOUND: 'ARTICLE_NOT_FOUND',
  ARTICLE_INVALID_STATE: 'ARTICLE_INVALID_STATE',

  // --- Phase 5: reviewer workflow ----------------------------------------
  ARTICLE_ALREADY_CLAIMED: 'ARTICLE_ALREADY_CLAIMED',
  REVIEW_LOCK_EXPIRED: 'REVIEW_LOCK_EXPIRED',

  // --- Phase 7: publishing -----------------------------------------------
  // `ARTICLE_INVALID_STATE` remains the general case; these exist so the
  // client can explain precisely why a publishing action was refused.
  ARTICLE_NOT_APPROVED: 'ARTICLE_NOT_APPROVED',
  ARTICLE_ALREADY_PUBLISHED: 'ARTICLE_ALREADY_PUBLISHED',
  ARTICLE_NOT_PUBLISHED: 'ARTICLE_NOT_PUBLISHED',
  ARTICLE_NOT_SCHEDULED: 'ARTICLE_NOT_SCHEDULED',
  SCHEDULE_TIME_INVALID: 'SCHEDULE_TIME_INVALID',

  // --- Phase 8: engagement -----------------------------------------------
  /** The article is not published, so it cannot be engaged with. */
  ARTICLE_NOT_INTERACTABLE: 'ARTICLE_NOT_INTERACTABLE',
  COMMENT_NOT_FOUND: 'COMMENT_NOT_FOUND',
  /** The comment is a tombstone: it cannot be edited, liked or replied to. */
  COMMENT_DELETED: 'COMMENT_DELETED',

  // --- Phase 9: discovery --------------------------------------------------
  SEARCH_QUERY_INVALID: 'SEARCH_QUERY_INVALID',
  CATEGORY_NOT_FOUND: 'CATEGORY_NOT_FOUND',

  // --- Phase 11: moderation/admin -----------------------------------------
  REPORT_NOT_FOUND: 'REPORT_NOT_FOUND',
  REPORT_ALREADY_RESOLVED: 'REPORT_ALREADY_RESOLVED',
  /** `DELETE_CONTENT`/`WARN` requested against an ARTICLE report. */
  REPORT_ACTION_UNSUPPORTED: 'REPORT_ACTION_UNSUPPORTED',
  REMOVAL_REQUEST_NOT_FOUND: 'REMOVAL_REQUEST_NOT_FOUND',
  REMOVAL_REQUEST_ALREADY_RESOLVED: 'REMOVAL_REQUEST_ALREADY_RESOLVED',

  // --- Article images (docs/PRD.md §15.3) ----------------------------------
  /** Not a JPEG, PNG or WebP image — by content, type or extension. */
  MEDIA_UNSUPPORTED_TYPE: 'MEDIA_UNSUPPORTED_TYPE',
  /** Over the byte, dimension or pixel ceiling. */
  MEDIA_TOO_LARGE: 'MEDIA_TOO_LARGE',
  /** No image storage is configured on this server. */
  MEDIA_UPLOADS_DISABLED: 'MEDIA_UPLOADS_DISABLED',
  /** The storage provider failed; nothing was saved. */
  MEDIA_STORAGE_FAILED: 'MEDIA_STORAGE_FAILED',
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
