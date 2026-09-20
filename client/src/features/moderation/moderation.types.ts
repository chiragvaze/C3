/** Types for the Phase 11 moderation surface (docs/API.md §11, §12). */

export type ReportReason = 'SPAM' | 'INAPPROPRIATE' | 'COPYRIGHT' | 'FALSE_INFORMATION' | 'OTHER';
export type ReportStatus = 'OPEN' | 'DISMISSED' | 'ACTION_TAKEN';
export type ReportTargetType = 'ARTICLE' | 'COMMENT';
export type ReportAction = 'DISMISS' | 'DELETE_CONTENT' | 'WARN';

export interface ReportReporter {
  id: string;
  fullName: string;
  username: string;
}

export type ReportTargetSummary =
  | { type: 'ARTICLE'; id: string; title: string; slug: string; status: string }
  | { type: 'COMMENT'; id: string; content: string; deleted: boolean; articleId: string }
  | null;

export interface AdminReport {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  status: ReportStatus;
  adminAction: string | null;
  reporter: ReportReporter | null;
  target: ReportTargetSummary;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AdminReportListResponse {
  reports: AdminReport[];
  total: number;
  page: number;
  limit: number;
}

export type RemovalRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface RemovalRequestArticle {
  id: string;
  title: string;
  slug: string;
  status: string;
}

export interface RemovalRequestRequester {
  id: string;
  fullName: string;
  username: string;
}

export interface RemovalRequest {
  id: string;
  status: RemovalRequestStatus;
  reason: string;
  adminComment: string | null;
  article: RemovalRequestArticle | null;
  requester: RemovalRequestRequester | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface RemovalRequestListResponse {
  requests: RemovalRequest[];
  total: number;
  page: number;
  limit: number;
}

export interface AuditLogActor {
  id: string;
  fullName: string;
  username: string;
}

export interface AuditLogEntry {
  id: string;
  actor: AuditLogActor | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditLogListResponse {
  logs: AuditLogEntry[];
  total: number;
  page: number;
  limit: number;
}
