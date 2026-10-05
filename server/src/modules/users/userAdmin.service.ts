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
  ReviewerAssignmentInput,
  TeacherApprovalInput,
} from './userAdmin.validation.js';
import { invalidateDiscoveryCache } from '../discovery/discovery.cache.js';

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

export async function listUsers(query: ListAdminUsersInput): Promise<AdminUserListResult> {
  const { users, total } = await userRepository.listUsersForAdmin({
    ...(query.q ? { pattern: containsPattern(query.q) } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.accountStatus ? { accountStatus: query.accountStatus } : {}),
    ...(query.teacherApprovalStatus ? { teacherApprovalStatus: query.teacherApprovalStatus } : {}),
    page: query.page,
    limit: query.limit,
  });

  return { users: users.map(toAdminUser), total, page: query.page, limit: query.limit };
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

/** Step 4 of every action: the atomic update matched nothing. */
async function resolveNoMatch(
  targetId: Types.ObjectId,
  isDesired: (user: UserDocument) => boolean,
): Promise<AdminUserActionResult> {
  const current = await userRepository.findById(targetId.toString());
  if (current && isDesired(current)) {
    return { user: toAdminUser(current), changed: false };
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
    return { user: toAdminUser(target), changed: false };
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
  return { user: toAdminUser(updated), changed: true };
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
    if (target.role !== 'REVIEWER') return { user: toAdminUser(target), changed: false };

    const updated = await userRepository.revokeReviewerRole(
      target._id,
      target.teacherApprovalStatus as TeacherApprovalStatus,
    );
    if (!updated) return resolveNoMatch(target._id, (user) => user.role !== 'REVIEWER');

    await audit(admin, updated._id, 'REVIEWER_REVOKED', {
      previousRole: 'REVIEWER',
      newRole: updated.role,
    });
    return { user: toAdminUser(updated), changed: true };
  }

  if (target.role === 'REVIEWER') return { user: toAdminUser(target), changed: false };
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
  return { user: toAdminUser(updated), changed: true };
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

  if (target.accountStatus === desired) return { user: toAdminUser(target), changed: false };

  const updated =
    desired === 'ARCHIVED'
      ? await userRepository.archiveUser(target._id, new Date())
      : await userRepository.restoreUser(target._id);
  if (!updated) return resolveNoMatch(target._id, (user) => user.accountStatus === desired);
  // Public article summaries show an archived author as a former member.
  await invalidateDiscoveryCache(desired === 'ARCHIVED' ? 'author archived' : 'author restored');

  await audit(admin, updated._id, desired === 'ARCHIVED' ? 'USER_ARCHIVED' : 'USER_RESTORED', {
    previousStatus: target.accountStatus,
  });
  return { user: toAdminUser(updated), changed: true };
}
