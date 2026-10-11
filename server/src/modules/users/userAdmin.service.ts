import type { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { containsPattern } from '../../utils/searchQuery.js';
import { recordAudit } from '../audit/audit.service.js';
import type { AuditAction } from '../audit/auditLog.model.js';
import type { UserDocument } from './user.model.js';
import * as userRepository from './user.repository.js';
import { toAdminUser } from './user.dto.js';
import type { AdminUserDto, AdminUserListResult, TeacherApprovalStatus } from './user.types.js';
import type {
  AccountStatusInput,
  ListAdminUsersInput,
  PublishingPermissionInput,
  ReviewerAssignmentInput,
  TeacherApprovalInput,
} from './userAdmin.validation.js';
import { invalidateDiscoveryCache } from '../discovery/discovery.cache.js';
import {
  withdrawSchedulesCreatedBy,
  type ScheduleWithdrawalReason,
} from '../publishing/publishing.service.js';

/**
 * Admin user management (docs/API.md §13, docs/PRD.md §6.4, docs/SECURITY.md §6.2).
 *
 * Teacher approval, reviewer grant/revoke and account archive/restore — the
 * Phase 11 capabilities that production otherwise had to perform in the
 * database.
 *
 * Every action follows the same shape:
 *
 *  1. Load the target and refuse the two unsafe targets outright: the
 *     administrator's own account, and any ADMIN account. This API never
 *     changes an administrator — which also means it cannot lock the system
 *     out of its last one.
 *  2. Explain an invalid state with a specific `409`, so the administrator
 *     learns why (unverified email, archived account, …).
 *  3. Apply the change as one atomic conditional update whose filter repeats
 *     every precondition (`user.repository.ts`).
 *  4. If that update matched nothing, re-read: already in the requested state
 *     means a concurrent request won, and this one is a no-op success;
 *     anything else is a `409`.
 *
 * Only a request that actually changed the account writes an audit record, so
 * concurrent duplicates produce exactly one change and exactly one entry.
 */

export interface AdminUserActionResult {
  user: AdminUserDto;
  /** False when the account was already in the requested state. */
  changed: boolean;
}

const CHANGED_CONCURRENTLY =
  'This account changed while your request was being processed. Reload and try again.';

/**
 * Admin rows, with the administrator who granted each publishing permission
 * resolved in one batched lookup rather than one query per row.
 */
async function presentMany(users: UserDocument[]): Promise<AdminUserDto[]> {
  const grantorIds = [
    ...new Map(
      users
        .map((user) => user.publishing?.grantedBy ?? null)
        .filter((id): id is Types.ObjectId => id !== null)
        .map((id) => [id.toString(), id]),
    ).values(),
  ];
  const grantors =
    grantorIds.length > 0
      ? new Map((await userRepository.findByIds(grantorIds)).map((u) => [u.id as string, u]))
      : new Map<string, UserDocument>();

  return users.map((user) =>
    toAdminUser(user, grantors.get(user.publishing?.grantedBy?.toString() ?? '') ?? null),
  );
}

async function present(user: UserDocument): Promise<AdminUserDto> {
  const [dto] = await presentMany([user]);
  return dto as AdminUserDto;
}

export async function listUsers(query: ListAdminUsersInput): Promise<AdminUserListResult> {
  const { users, total } = await userRepository.listUsersForAdmin({
    ...(query.q ? { pattern: containsPattern(query.q) } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.accountStatus ? { accountStatus: query.accountStatus } : {}),
    ...(query.teacherApprovalStatus ? { teacherApprovalStatus: query.teacherApprovalStatus } : {}),
    page: query.page,
    limit: query.limit,
  });

  return { users: await presentMany(users), total, page: query.page, limit: query.limit };
}

/** Step 1 of every action. */
async function loadTarget(admin: UserDocument, targetId: string): Promise<UserDocument> {
  const target = await userRepository.findById(targetId);
  if (!target) throw ApiError.notFound('User not found.');

  if (target._id.equals(admin._id)) {
    throw ApiError.forbidden('You cannot change your own account from user management.');
  }
  if (target.role === 'ADMIN') {
    throw ApiError.forbidden('Administrator accounts cannot be changed from user management.');
  }
  return target;
}

async function audit(
  admin: UserDocument,
  target: Types.ObjectId,
  action: AuditAction,
  metadata: Record<string, unknown>,
): Promise<void> {
  await recordAudit({ actorId: admin._id, action, targetType: 'USER', targetId: target, metadata });
  // Ids only — never an address or any credential (docs/CODING-RULES.md §18).
  logger.info(`Admin ${admin.id as string}: ${action} for user ${target.toString()}.`);
}

/**
 * Apply a write that ends an account's publishing authority, withdrawing the
 * pending schedules that account created (docs/SECURITY.md §6.3: a reviewer's
 * schedule does not outlive their permission).
 *
 * The withdrawal runs on both sides of the write. Before it, so that by the
 * time the revocation is visible no schedule of theirs is still `SCHEDULED`
 * for a scheduler tick to publish on the strength of a permission check made
 * a moment earlier. After it, to catch a schedule the reviewer set — still
 * legitimately — between the first pass and the write. The scheduler's own
 * check at publication time backs up both.
 */
async function revokingPublishingAuthority<T>(
  admin: UserDocument,
  target: UserDocument,
  reason: ScheduleWithdrawalReason,
  write: () => Promise<T | null>,
): Promise<{ updated: T | null; withdrawnSchedules: string[] }> {
  const before = await withdrawSchedulesCreatedBy(admin, target._id, reason);
  const updated = await write();
  const after = updated ? await withdrawSchedulesCreatedBy(admin, target._id, reason) : [];
  return { updated, withdrawnSchedules: [...before, ...after] };
}

/** Step 4 of every action: the atomic update matched nothing. */
async function resolveNoMatch(
  targetId: Types.ObjectId,
  isDesired: (user: UserDocument) => boolean,
): Promise<AdminUserActionResult> {
  const current = await userRepository.findById(targetId.toString());
  if (current && isDesired(current)) {
    return { user: await present(current), changed: false };
  }
  throw ApiError.conflict(CHANGED_CONCURRENTLY);
}

/**
 * Approve or reject a teacher registration (docs/USER-FLOWS.md §3:
 * "PENDING ADMIN APPROVAL → Approve → ACTIVE, or Reject → REJECTED").
 *
 * Allowed moves, for an email-verified, active teacher only:
 *
 *   PENDING  → APPROVED | REJECTED
 *   REJECTED → APPROVED   (reconsideration — recorded as TEACHER_APPROVED
 *                          with `previousStatus: 'REJECTED'`)
 *
 * Re-sending the current decision is a no-op. APPROVED → REJECTED is refused:
 * an approved teacher is removed with archive, not by rewriting the decision.
 */
export async function setTeacherApproval(
  admin: UserDocument,
  targetId: string,
  input: TeacherApprovalInput,
): Promise<AdminUserActionResult> {
  const target = await loadTarget(admin, targetId);
  const decision = input.status;

  if (target.teacherApprovalStatus === 'NOT_APPLICABLE') {
    throw ApiError.conflict('Only teacher registrations can be approved or rejected.');
  }
  if (target.teacherApprovalStatus === decision) {
    return { user: await present(target), changed: false };
  }
  const from = target.teacherApprovalStatus;
  const allowed = from === 'PENDING' || (from === 'REJECTED' && decision === 'APPROVED');
  if (!allowed) {
    throw ApiError.conflict('This teacher registration has already been decided.');
  }
  if (target.accountStatus !== 'ACTIVE') {
    throw ApiError.conflict('Restore this account before deciding its registration.');
  }
  if (!target.emailVerified) {
    throw ApiError.conflict('This teacher has not verified their email address yet.');
  }

  const updated = await userRepository.decideTeacherApproval(
    target._id,
    from as 'PENDING' | 'REJECTED',
    decision,
  );
  if (!updated) {
    return resolveNoMatch(target._id, (user) => user.teacherApprovalStatus === decision);
  }

  await audit(
    admin,
    updated._id,
    decision === 'APPROVED' ? 'TEACHER_APPROVED' : 'TEACHER_REJECTED',
    { previousStatus: from },
  );
  return { user: await present(updated), changed: true };
}

/**
 * Grant or revoke REVIEWER (docs/PRD.md §6.4 "Grant/revoke Reviewer
 * permissions").
 *
 * Grant: an active, verified student, or an approved teacher. Revoke: returns
 * the account to the identity it registered with (see
 * `revokeReviewerRole`). Neither can reach ADMIN.
 */
export async function setReviewer(
  admin: UserDocument,
  targetId: string,
  input: ReviewerAssignmentInput,
): Promise<AdminUserActionResult> {
  const target = await loadTarget(admin, targetId);

  if (!input.reviewer) {
    if (target.role !== 'REVIEWER') return { user: await present(target), changed: false };

    const { updated, withdrawnSchedules } = await revokingPublishingAuthority(
      admin,
      target,
      'REVIEWER_ROLE_REVOKED',
      () =>
        userRepository.revokeReviewerRole(
          target._id,
          target.teacherApprovalStatus as TeacherApprovalStatus,
        ),
    );
    if (!updated) return resolveNoMatch(target._id, (user) => user.role !== 'REVIEWER');

    await audit(admin, updated._id, 'REVIEWER_REVOKED', {
      previousRole: 'REVIEWER',
      newRole: updated.role,
      // Publishing permission ends with the reviewer role (same write).
      publishingPermissionRevoked: target.publishing?.canPublish === true,
      withdrawnSchedules,
    });
    return { user: await present(updated), changed: true };
  }

  if (target.role === 'REVIEWER') return { user: await present(target), changed: false };
  if (target.accountStatus !== 'ACTIVE') {
    throw ApiError.conflict('Restore this account before granting reviewer access.');
  }
  if (!target.emailVerified) {
    throw ApiError.conflict('This account has not verified its email address yet.');
  }
  if (target.role === 'TEACHER' && target.teacherApprovalStatus !== 'APPROVED') {
    throw ApiError.conflict('Approve this teacher registration before granting reviewer access.');
  }

  const previousRole = target.role;
  const updated = await userRepository.grantReviewerRole(target._id);
  if (!updated) return resolveNoMatch(target._id, (user) => user.role === 'REVIEWER');

  await audit(admin, updated._id, 'REVIEWER_GRANTED', { previousRole, newRole: 'REVIEWER' });
  return { user: await present(updated), changed: true };
}

/**
 * Grant or revoke a reviewer's publishing permission (docs/SECURITY.md §6.3).
 *
 * Grant: an active, verified REVIEWER only — never a student, teacher or
 * administrator, and never the caller's own account (`loadTarget`). Revoke:
 * any account that holds it. The change is a capability, not a role: the
 * account stays a REVIEWER either way.
 *
 * Takes effect on the reviewer's next request, because authorization reads
 * the user from the database every time (`requireAuth`).
 */
export async function setPublishingPermission(
  admin: UserDocument,
  targetId: string,
  input: PublishingPermissionInput,
): Promise<AdminUserActionResult> {
  const target = await loadTarget(admin, targetId);
  const current = target.publishing?.canPublish === true;

  if (!input.canPublish) {
    if (!current) return { user: await present(target), changed: false };

    const { updated, withdrawnSchedules } = await revokingPublishingAuthority(
      admin,
      target,
      'PUBLISHING_PERMISSION_REVOKED',
      () => userRepository.revokePublishingPermission(target._id),
    );
    if (!updated) {
      return resolveNoMatch(target._id, (user) => user.publishing?.canPublish !== true);
    }

    await audit(admin, updated._id, 'PUBLISHING_PERMISSION_REVOKED', {
      previousValue: true,
      newValue: false,
      role: updated.role,
      withdrawnSchedules,
    });
    return { user: await present(updated), changed: true };
  }

  if (current && target.role === 'REVIEWER') return { user: await present(target), changed: false };
  if (target.role !== 'REVIEWER') {
    throw ApiError.conflict('Publishing permission can only be granted to a reviewer.');
  }
  if (target.accountStatus !== 'ACTIVE') {
    throw ApiError.conflict('Restore this account before granting publishing permission.');
  }
  if (!target.emailVerified) {
    throw ApiError.conflict('This account has not verified its email address yet.');
  }

  const updated = await userRepository.grantPublishingPermission(target._id, admin._id, new Date());
  if (!updated) {
    return resolveNoMatch(
      target._id,
      (user) => user.role === 'REVIEWER' && user.publishing?.canPublish === true,
    );
  }

  await audit(admin, updated._id, 'PUBLISHING_PERMISSION_GRANTED', {
    previousValue: false,
    newValue: true,
    role: updated.role,
  });
  return { user: await present(updated), changed: true };
}

/**
 * Archive or restore an account (docs/PRD.md §29 "Archived Profiles": the
 * user cannot log in unless restored by Admin; published work keeps its
 * attribution as a Former Member).
 *
 * Takes effect on the next request: roles and status are read from the
 * database on every request, so an archived user's existing session stops
 * working immediately.
 */
export async function setAccountStatus(
  admin: UserDocument,
  targetId: string,
  input: AccountStatusInput,
): Promise<AdminUserActionResult> {
  const target = await loadTarget(admin, targetId);
  const desired = input.status;

  if (target.accountStatus === desired) return { user: await present(target), changed: false };

  let updated: UserDocument | null;
  let withdrawnSchedules: string[] = [];
  if (desired === 'ARCHIVED') {
    // An archived account has no publishing authority (`hasPublishingPermission`).
    ({ updated, withdrawnSchedules } = await revokingPublishingAuthority(
      admin,
      target,
      'ACCOUNT_ARCHIVED',
      () => userRepository.archiveUser(target._id, new Date()),
    ));
  } else {
    updated = await userRepository.restoreUser(target._id);
  }
  if (!updated) return resolveNoMatch(target._id, (user) => user.accountStatus === desired);
  // Public article summaries show an archived author as a former member.
  await invalidateDiscoveryCache(desired === 'ARCHIVED' ? 'author archived' : 'author restored');

  await audit(admin, updated._id, desired === 'ARCHIVED' ? 'USER_ARCHIVED' : 'USER_RESTORED', {
    previousStatus: target.accountStatus,
    ...(desired === 'ARCHIVED' ? { withdrawnSchedules } : {}),
  });
  return { user: await present(updated), changed: true };
}
