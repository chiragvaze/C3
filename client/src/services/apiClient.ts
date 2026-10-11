import type { ApiResponse, ErrorCode, ErrorFields } from '../types/api.types';

const DEFAULT_API_BASE_URL = 'http://localhost:5000/api';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? DEFAULT_API_BASE_URL;

/** Error thrown for any unsuccessful API call, carrying the server's stable code. */
export class ApiRequestError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly fields: ErrorFields | undefined;

  constructor(code: ErrorCode, message: string, status: number, fields?: ErrorFields) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

function isApiResponse<TData>(value: unknown): value is ApiResponse<TData> {
  return typeof value === 'object' && value !== null && 'success' in value;
}

/**
 * Single entry point for API calls.
 *
 * Components must not call `fetch` directly (docs/CODING-RULES.md §5).
 * Credentials are always included so the auth cookie introduced in Phase 1
 * is sent without any per-call configuration.
 */
export async function request<TData>(path: string, options: RequestOptions = {}): Promise<TData> {
  const { body, headers, ...rest } = options;

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      credentials: 'include',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    // Network failure, DNS failure, CORS rejection or server not running.
    throw new ApiRequestError(
      'NETWORK_ERROR',
      'Could not reach the Core Coding Club API. Is the server running?',
      0,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiRequestError(
      'INTERNAL_ERROR',
      'The server returned an unreadable response.',
      response.status,
    );
  }

  if (!isApiResponse<TData>(payload)) {
    throw new ApiRequestError(
      'INTERNAL_ERROR',
      'The server returned an unexpected response shape.',
      response.status,
    );
  }

  if (!payload.success) {
    throw new ApiRequestError(
      payload.error.code,
      payload.error.message,
      response.status,
      payload.error.fields,
    );
  }

  return payload.data;
}

export const apiClient = {
  get: <TData>(path: string, options?: RequestOptions): Promise<TData> =>
    request<TData>(path, { ...options, method: 'GET' }),

  post: <TData>(path: string, body?: unknown, options?: RequestOptions): Promise<TData> =>
    request<TData>(path, { ...options, method: 'POST', ...(body === undefined ? {} : { body }) }),
};
