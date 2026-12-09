import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { logger } from '../../utils/logger.js';
import { recordAudit } from '../audit/audit.service.js';
import { UserModel, type UserDocument } from '../users/user.model.js';

/**
 * One-time production Admin bootstrap (docs/SECURITY.md §6.1).
 *
 * Registration can never produce an ADMIN (docs/SECURITY.md §6), and the
 * development `grant:role` script refuses to run in production — so a fresh
 * production deployment has no way to acquire its first administrator. This is
 * that way, and nothing more:
 *
 *  - It exists only in production, and only while the operator has set both
 *    `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_TOKEN`. Otherwise the route
 *    is indistinguishable from one that does not exist.
 *  - It never creates an account. The caller must already be signed in —
 *    which only a verified, active account can be — as exactly the configured
 *    address, and it promotes only that caller.
 *  - It needs a second secret besides the account's password: the bootstrap
 *    token from the host's secret store, compared in constant time. A stolen
 *    password alone is not enough, and neither is the token alone.
 *  - It closes for good once any ADMIN exists. There is no reset path; later
 *    role changes belong to an administrator, not to this mechanism.
 *
 * The token, the account's credentials and every other secret stay out of
 * the logs; attempts are logged by user id only.
 */

export interface AdminBootstrapConfig {
  /** True only in production with both variables set. */
  enabled: boolean;
  email: string | null;
  token: string | null;
}

/** Read at call time, so the route reflects the running configuration. */
export function adminBootstrapConfig(): AdminBootstrapConfig {
  const email = env.ADMIN_BOOTSTRAP_EMAIL ?? null;
  const token = env.ADMIN_BOOTSTRAP_TOKEN ?? null;
  return {
    enabled: env.NODE_ENV === 'production' && email !== null && token !== null,
    email,
    token,
  };
}

/** Constant-time comparison that does not leak the secret's length either. */
function tokenMatches(provided: string, expected: string): boolean {
  const a = createHash('sha256').update(provided, 'utf8').digest();
  const b = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(a, b);
}

/** Registration rules still apply: a pending or rejected teacher is not eligible. */
function isEligible(user: UserDocument): boolean {
  if (!user.emailVerified || user.accountStatus !== 'ACTIVE') return false;
  if (user.role === 'TEACHER' && user.teacherApprovalStatus !== 'APPROVED') return false;
  return true;
}

const REFUSED = 'Admin bootstrap is not permitted for this request.';

export interface AdminBootstrapResult {
  user: UserDocument;
  /** True when the caller was already the administrator — nothing changed. */
  alreadyAdmin: boolean;
}

export async function bootstrapAdmin(
  caller: UserDocument,
  providedToken: string,
  config: AdminBootstrapConfig = adminBootstrapConfig(),
): Promise<AdminBootstrapResult> {
  if (!config.enabled || config.email === null || config.token === null) {
    throw ApiError.notFound('Resource not found.');
  }

  // Both checks always run, and both failures read the same, so a caller
  // cannot learn which half was wrong.
  const tokenOk = tokenMatches(providedToken, config.token);
  const accountOk = caller.email === config.email;

  if (!tokenOk || !accountOk || !isEligible(caller)) {
    logger.warn(`Refused admin bootstrap attempt by user ${caller.id as string}.`);
    throw ApiError.forbidden(REFUSED);
  }

  // Idempotent: the configured administrator re-running it changes nothing.
  if (caller.role === 'ADMIN') {
    return { user: caller, alreadyAdmin: true };
  }

  // Exclude the caller: a concurrent request of theirs may have just promoted
  // them, which the guarded write below already reports as alreadyAdmin.
  if (await UserModel.exists({ role: 'ADMIN', _id: { $ne: caller._id } })) {
    logger.warn(
      `Refused admin bootstrap by user ${caller.id as string}: an administrator already exists.`,
    );
    throw ApiError.conflict(
      'An administrator already exists, so admin bootstrap is closed. Remove ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_TOKEN.',
    );
  }

  // The filter re-asserts every precondition so the write itself cannot
  // promote an account whose state changed since it was read.
  const previousRole = caller.role;
  const promoted = await UserModel.findOneAndUpdate(
    {
      _id: caller._id,
      email: config.email,
      emailVerified: true,
      accountStatus: 'ACTIVE',
      role: { $ne: 'ADMIN' },
    },
    { $set: { role: 'ADMIN' } },
    { new: true },
  ).exec();

  if (!promoted) {
    // A concurrent request by the same caller got there first.
    const current = await UserModel.findById(caller._id).exec();
    if (current?.role === 'ADMIN') return { user: current, alreadyAdmin: true };
    throw ApiError.forbidden(REFUSED);
  }

  await recordAudit({
    actorId: promoted._id,
    action: 'ADMIN_BOOTSTRAPPED',
    targetType: 'USER',
    targetId: promoted._id,
    metadata: { previousRole },
  });

  logger.info(
    `Admin bootstrap: user ${promoted.id as string} promoted from ${previousRole} to ADMIN.`,
  );
  return { user: promoted, alreadyAdmin: false };
}

/**
 * Startup reminder. An open bootstrap is meant to be temporary, and a
 * configuration left behind after an administrator exists is dead weight in
 * the secret store.
 */
export async function reportAdminBootstrapStatus(): Promise<void> {
  const config = adminBootstrapConfig();
  if (!config.enabled) return;

  if (await UserModel.exists({ role: 'ADMIN' })) {
    logger.warn(
      'ADMIN_BOOTSTRAP_EMAIL/ADMIN_BOOTSTRAP_TOKEN are set but an administrator already exists; bootstrap will refuse every request. Remove both variables.',
    );
    return;
  }

  logger.warn(
    'Admin bootstrap is OPEN (POST /api/bootstrap/admin) until an administrator exists. Remove ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_TOKEN afterwards.',
  );
}
