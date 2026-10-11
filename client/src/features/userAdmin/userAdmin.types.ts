import type { AccountStatus, TeacherApprovalStatus, UserRole } from '../auth/auth.types';

/** Transport shapes for admin user management (docs/API.md §13). */

export interface AdminUser {
  id: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  teacherApprovalStatus: TeacherApprovalStatus;
  emailVerified: boolean;
  /**
   * Reviewer publishing permission (docs/SECURITY.md §6.3). Optional because
   * an API older than this client omits it; absent means "not granted, and
   * not manageable from this page".
   */
  publishing?: {
    canPublish: boolean;
    grantedAt: string | null;
    grantedBy: { id: string; fullName: string; username: string } | null;
  };
  profile: {
    fullName: string;
    username: string;
    collegeId: string;
    department: string;
    year: number | null;
  };
  createdAt: string;
  lastLoginAt: string | null;
  archivedAt: string | null;
}

export interface AdminUserListResponse {
  users: AdminUser[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminUserActionResponse {
  user: AdminUser;
  /** False when the account was already in the requested state. */
  changed: boolean;
}

export interface AdminUserQuery {
  q?: string;
  role?: UserRole;
  accountStatus?: AccountStatus;
  teacherApprovalStatus?: TeacherApprovalStatus;
  page?: number;
  limit?: number;
}
