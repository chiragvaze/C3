import type { UserDocument } from './user.model.js';
import { hasPublishingPermission } from './permissions.js';
import type {
  AccountStatus,
  AdminUserDto,
  PublicUserDto,
  SelfUserDto,
  TeacherApprovalStatus,
  UserRole,
  UserSearchResultDto,
} from './user.types.js';

/**
 * Explicit document → DTO mapping (docs/CODING-RULES.md §8).
 *
 * Raw Mongoose documents are never serialised into a response. Building the
 * payload field by field means a future schema addition cannot silently start
 * leaking through the API.
 */

function socialLinksToObject(links: unknown): Record<string, string> {
  if (links instanceof Map) return Object.fromEntries(links as Map<string, string>);
  if (links && typeof links === 'object') return { ...(links as Record<string, string>) };
  return {};
}

/** For the authenticated user viewing their own account. Includes their email. */
export function toSelfUser(user: UserDocument): SelfUserDto {
  return {
    id: user.id as string,
    email: user.email,
    role: user.role as UserRole,
    accountStatus: user.accountStatus as AccountStatus,
    teacherApprovalStatus: user.teacherApprovalStatus as TeacherApprovalStatus,
    emailVerified: user.emailVerified,
    permissions: { canPublish: hasPublishingPermission(user) },
    profile: {
      fullName: user.profile.fullName,
      username: user.profile.username,
      profilePhoto: user.profile.profilePhoto ?? null,
      collegeId: user.profile.collegeId,
      department: user.profile.department,
      year: user.profile.year ?? null,
      bio: user.profile.bio ?? null,
      socialLinks: socialLinksToObject(user.profile.socialLinks),
    },
    createdAt: (user.createdAt as Date).toISOString(),
  };
}

/**
 * For any other viewer.
 *
 * Email, password hash, college id and approval state are all omitted
 * (docs/SECURITY.md §19, docs/PRD.md §29).
 */
export function toPublicUser(user: UserDocument): PublicUserDto {
  return {
    id: user.id as string,
    role: user.role as UserRole,
    accountStatus: user.accountStatus as AccountStatus,
    isFormerMember: user.accountStatus === 'ARCHIVED',
    profile: {
      fullName: user.profile.fullName,
      username: user.profile.username,
      profilePhoto: user.profile.profilePhoto ?? null,
      department: user.profile.department,
      year: user.profile.year ?? null,
      bio: user.profile.bio ?? null,
      socialLinks: socialLinksToObject(user.profile.socialLinks),
    },
  };
}

/** A row in `GET /api/users/search` (docs/API.md §8, Phase 9 decision BD-8). */
export function toUserSearchResult(user: UserDocument): UserSearchResultDto {
  return {
    id: user.id as string,
    fullName: user.profile.fullName,
    username: user.profile.username,
    profilePhoto: user.profile.profilePhoto ?? null,
    isFormerMember: user.accountStatus === 'ARCHIVED',
  };
}

/** A row in the admin user-management list (docs/API.md §13). Admin-only. */
export function toAdminUser(user: UserDocument, grantor: UserDocument | null = null): AdminUserDto {
  // Only a REVIEWER's grant means anything (see `hasPublishingPermission`);
  // a stale flag on any other role is reported as not granted.
  const canPublish = user.role === 'REVIEWER' && user.publishing?.canPublish === true;

  return {
    id: user.id as string,
    email: user.email,
    role: user.role as UserRole,
    accountStatus: user.accountStatus as AccountStatus,
    teacherApprovalStatus: user.teacherApprovalStatus as TeacherApprovalStatus,
    emailVerified: user.emailVerified,
    publishing: {
      canPublish,
      grantedAt:
        canPublish && user.publishing?.grantedAt ? user.publishing.grantedAt.toISOString() : null,
      grantedBy:
        canPublish && grantor
          ? {
              id: grantor.id as string,
              fullName: grantor.profile.fullName,
              username: grantor.profile.username,
            }
          : null,
    },
    profile: {
      fullName: user.profile.fullName,
      username: user.profile.username,
      collegeId: user.profile.collegeId,
      department: user.profile.department,
      year: user.profile.year ?? null,
    },
    createdAt: (user.createdAt as Date).toISOString(),
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    archivedAt: user.archivedAt ? user.archivedAt.toISOString() : null,
  };
}
