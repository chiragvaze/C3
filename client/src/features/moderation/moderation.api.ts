import { apiClient, request } from '../../services/apiClient';
import type {
  AdminReportListResponse,
  AuditLogListResponse,
  RemovalRequestListResponse,
  ReportAction,
  RemovalRequestStatus,
} from './moderation.types';

/**
 * Typed access to the Phase 11 moderation endpoints (docs/API.md §11, §12,
 * and `GET /api/admin/audit-logs`, documented in `ARCHITECTURE.md` §12 note).
 *
 * Every one of these is authorised again on the server; nothing here is a
 * security control (docs/SECURITY.md §1).
 */

function pagingQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) query.set(key, String(value));
  }
  const suffix = query.toString();
  return suffix ? `?${suffix}` : '';
}

// --- Reports ----------------------------------------------------------------

export function fetchAdminReports(
  params: { status?: string; targetType?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AdminReportListResponse> {
  return apiClient.get<AdminReportListResponse>(
    `/admin/reports${pagingQuery(params)}`,
    signal ? { signal } : {},
  );
}

export function resolveReport(id: string, action: ReportAction): Promise<{ report: unknown }> {
  return request<{ report: unknown }>(`/admin/reports/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { action },
  });
}

// --- Removal requests ---------------------------------------------------------

export function fetchAdminRemovalRequests(
  params: { status?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<RemovalRequestListResponse> {
  return apiClient.get<RemovalRequestListResponse>(
    `/admin/removal-requests${pagingQuery(params)}`,
    signal ? { signal } : {},
  );
}

export function resolveRemovalRequest(
  id: string,
  status: RemovalRequestStatus,
  adminComment?: string,
): Promise<{ request: unknown }> {
  return request<{ request: unknown }>(`/admin/removal-requests/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: adminComment ? { status, adminComment } : { status },
  });
}

/** The author-facing half: request removal of one's own published article. */
export function createRemovalRequest(
  articleId: string,
  reason: string,
): Promise<{ request: unknown }> {
  return request<{ request: unknown }>(
    `/articles/${encodeURIComponent(articleId)}/removal-request`,
    { method: 'POST', body: { reason } },
  );
}

// --- Audit log ----------------------------------------------------------------

export function fetchAuditLogs(
  params: { action?: string; targetType?: string; page?: number; limit?: number } = {},
  signal?: AbortSignal,
): Promise<AuditLogListResponse> {
  return apiClient.get<AuditLogListResponse>(
    `/admin/audit-logs${pagingQuery(params)}`,
    signal ? { signal } : {},
  );
}
