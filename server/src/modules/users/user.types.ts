import type { PublicArticleSummaryDto } from '../articles/article.types.js';

/**
 * User enums exactly as documented in `docs/ARCHITECTURE.md` §7 and
 * `docs/DATABASE.md` §2. Do not rename or extend these values without
 * updating the documentation first.
 */

export const USER_ROLES = ['STUDENT', 'TEACHER', 'REVIEWER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ACCOUNT_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const TEACHER_APPROVAL_STATUSES = [
  'NOT_APPLICABLE',
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;
export type TeacherApprovalStatus = (typeof TEACHER_APPROVAL_STATUSES)[number];

/**
 * Roles a client is permitted to request at registration.
 *
 * REVIEWER and ADMIN are granted by an Admin only — never self-assigned
 * (docs/SECURITY.md §6).
 */
export const SELF_REGISTERABLE_ROLES = ['STUDENT', 'TEACHER'] as const;
export type SelfRegisterableRole = (typeof SELF_REGISTERABLE_ROLES)[number];

/** Shape returned to the authenticated user about themselves. */
export interface SelfUserDto {
  id: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  teacherApprovalStatus: TeacherApprovalStatus;
  emailVerified: boolean;
  /**
   * Capabilities beyond the role itself, resolved server-side. The client may
   * use these only to decide what to show; every action is authorised again.
   */
  permissions: {
    /** ADMIN, or a REVIEWER holding an administrator's publishing grant. */
    canPublish: boolean;
  };
  profile: {
    fullName: string;
    username: string;
    profilePhoto: string | null;
    collegeId: string;
    department: string;
    year: number | null;
    bio: string | null;
    socialLinks: Record<string, string>;
  };
  createdAt: string;
}

/** Shape safe for any public consumer. Never includes email. */
export interface PublicUserDto {
  id: string;
  role: UserRole;
  accountStatus: AccountStatus;
  /**
   * True once the account has been archived. Published work keeps its original
   * attribution, so the profile remains reachable and is labelled rather than
   * removed (docs/PRD.md §29).
   */
  isFormerMember: boolean;
  profile: {
    fullName: string;
    username: string;
    profilePhoto: string | null;
    department: string;
    year: number | null;
    bio: string | null;
    socialLinks: Record<string, string>;
  };
}

/**
 * A public profile plus the username that was requested.
 *
 * When `requestedUsername` differs from the profile's current username, the
 * caller reached it through a previous name and should move to the canonical
 * URL (docs/PRD.md §30).
 */
export interface ProfileLookupDto {
  user: PublicUserDto;
  requestedUsername: string;
  canonicalUsername: string;
  isRedirect: boolean;
  /**
   * The author's published articles (docs/PRD.md §29, docs/UI-UX.md §10).
   *
   * Published only, so a profile never discloses drafts or work in review.
   * Preserved for archived accounts, whose published work remains part of the
   * college archive.
   */
  articles: PublicArticleSummaryDto[];
  articleTotal: number;
  /**
   * Articles this user has reposted (docs/PRD.md §23.2).
   *
   * References to the original articles, carrying their original authors'
   * attribution — never a copy of the content.
   */
  reposts: PublicArticleSummaryDto[];
  repostTotal: number;
}

/**
 * A row in `GET /api/users/search` (docs/API.md §8, Phase 9 decision BD-8).
 *
 * Deliberately narrower than `PublicUserDto`: no department, year, bio or
 * social links — a search result is an identity to click through, not a
 * profile. Email is never a field here and never a search target
 * (docs/PRD.md §11, docs/SECURITY.md §19).
 */
export interface UserSearchResultDto {
  id: string;
  fullName: string;
  username: string;
  profilePhoto: string | null;
  isFormerMember: boolean;
}

export interface UserSearchResult {
  users: UserSearchResultDto[];
  total: number;
  page: number;
  limit: number;
}

/**
 * A row in the admin user-management list (docs/API.md §13).
 *
 * Admin-only. Carries the email — an administrator needs it to recognise a
 * legitimate college account before approving it — and the account-state
 * fields the actions depend on. Never the password hash, and no token of any
 * kind: those live in other fields or collections this DTO does not read.
 */
export interface AdminUserDto {
  id: string;
  email: string;
  role: UserRole;
  accountStatus: AccountStatus;
  teacherApprovalStatus: TeacherApprovalStatus;
  emailVerified: boolean;
  /** Reviewer publishing permission (docs/SECURITY.md §6.3). */
  publishing: {
    canPublish: boolean;
    grantedAt: string | null;
    /** The administrator who granted it; null when not granted or unknown. */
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

export interface AdminUserListResult {
  users: AdminUserDto[];
  total: number;
  page: number;
  limit: number;
}
