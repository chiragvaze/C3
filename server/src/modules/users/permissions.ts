import type { UserDocument } from './user.model.js';

/**
 * Capability checks that are not a plain role comparison (docs/SECURITY.md §6.3).
 *
 * Every input is read from the database-loaded user that `requireAuth` attaches
 * on each request, so granting or revoking a capability takes effect on the
 * caller's very next request — there is no token claim to wait out.
 */

/**
 * May this account publish, schedule or cancel the schedule of an approved
 * article?
 *
 * - ADMIN: always (docs/PRD.md §22).
 * - REVIEWER: only while an administrator's explicit grant is in force.
 * - Everyone else: never — and the grant flag is ignored on any other role,
 *   so a stale flag on a former reviewer can never authorise anything.
 *
 * An archived or unverified account never has a session, but the check is
 * repeated here so this function is safe to call from anywhere.
 */
export function hasPublishingPermission(user: UserDocument): boolean {
  if (user.accountStatus !== 'ACTIVE' || !user.emailVerified) return false;
  if (user.role === 'ADMIN') return true;
  return user.role === 'REVIEWER' && user.publishing?.canPublish === true;
}
