import { apiClient, request } from '../../services/apiClient';
import type {
  AdminUserActionResponse,
  AdminUserListResponse,
  AdminUserQuery,
} from './userAdmin.types';

/**
 * Typed access to admin user management (docs/API.md §13).
 *
 * Every call is authorised again on the server — ADMIN only, never the
 * caller's own account, never an administrator's — so nothing here is a
 * security control (docs/SECURITY.md §1).
 */

export function fetchAdminUsers(
  params: AdminUserQuery = {},
  signal?: AbortSignal,
): Promise<AdminUserListResponse> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const suffix = query.toString();
  return apiClient.get<AdminUserListResponse>(
    `/admin/users${suffix ? `?${suffix}` : ''}`,
    signal ? { signal } : {},
  );
}

export function setTeacherApproval(
  id: string,
  status: 'APPROVED' | 'REJECTED',
): Promise<AdminUserActionResponse> {
  return request<AdminUserActionResponse>(
    `/admin/users/${encodeURIComponent(id)}/teacher-approval`,
    { method: 'PATCH', body: { status } },
  );
}

export function setReviewer(id: string, reviewer: boolean): Promise<AdminUserActionResponse> {
  return request<AdminUserActionResponse>(`/admin/users/${encodeURIComponent(id)}/reviewer`, {
    method: 'PATCH',
    body: { reviewer },
  });
}

/** Grant (`true`) or revoke (`false`) a reviewer's publishing permission. */
export function setPublishingPermission(
  id: string,
  canPublish: boolean,
): Promise<AdminUserActionResponse> {
  return request<AdminUserActionResponse>(`/admin/users/${encodeURIComponent(id)}/publishing`, {
    method: 'PATCH',
    body: { canPublish },
  });
}

export function setAccountStatus(
  id: string,
  status: 'ACTIVE' | 'ARCHIVED',
): Promise<AdminUserActionResponse> {
  return request<AdminUserActionResponse>(`/admin/users/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: { status },
  });
}
