import { apiClient } from '../../services/apiClient';
import type {
  AuthUser,
  MessageResponse,
  RegistrationPayload,
  RegistrationResponse,
  VerificationResponse,
} from './auth.types';

/**
 * Typed access to the documented auth endpoints (docs/API.md §2).
 *
 * No session token is ever handled here — authentication rides on an
 * HTTP-only cookie the browser manages, which is why `apiClient` always sends
 * `credentials: 'include'`.
 */

export function register(payload: RegistrationPayload): Promise<RegistrationResponse> {
  return apiClient.post<RegistrationResponse>('/auth/register', payload);
}

export function verifyEmail(token: string): Promise<VerificationResponse> {
  return apiClient.post<VerificationResponse>('/auth/verify-email', { token });
}

export function login(
  email: string,
  password: string,
  rememberMe: boolean,
): Promise<{ user: AuthUser }> {
  return apiClient.post<{ user: AuthUser }>('/auth/login', { email, password, rememberMe });
}

export function logout(): Promise<MessageResponse> {
  return apiClient.post<MessageResponse>('/auth/logout');
}

export function forgotPassword(email: string): Promise<MessageResponse> {
  return apiClient.post<MessageResponse>('/auth/forgot-password', { email });
}

export function resetPassword(token: string, password: string): Promise<MessageResponse> {
  return apiClient.post<MessageResponse>('/auth/reset-password', { token, password });
}

export function fetchCurrentUser(signal?: AbortSignal): Promise<{ user: AuthUser }> {
  return apiClient.get<{ user: AuthUser }>('/auth/me', signal ? { signal } : {});
}
