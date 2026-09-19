import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { isProduction } from '../config/env.js';
import { UserModel } from '../modules/users/user.model.js';
import { logger } from '../utils/logger.js';

/**
 * Development-only role promotion.
 *
 * Registration is restricted to STUDENT and TEACHER (docs/SECURITY.md §6), and
 * the administrative endpoint that grants REVIEWER belongs to a later phase.
 * This script fills that gap for local development and testing only.
 *
 * It does not weaken production authorization:
 *   - it refuses to run when NODE_ENV is production;
 *   - it is a CLI, reachable only by someone who already has database and
 *     shell access — nothing is exposed over HTTP;
 *   - it promotes an existing, already-registered account rather than
 *     creating one, so it cannot mint credentials.
 *
 * Usage:
 *   npm run grant:role -- --email=someone@vcet.edu.in --role=REVIEWER
 */

const PROMOTABLE_ROLES = ['STUDENT', 'TEACHER', 'REVIEWER', 'ADMIN'] as const;
type PromotableRole = (typeof PROMOTABLE_ROLES)[number];

function readFlag(name: string): string | undefined {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match?.slice(prefix.length);
}

function usage(message: string): never {
  logger.error(message);
  logger.error('Usage: npm run grant:role -- --email=<address> --role=<ROLE>');
  logger.error(`Roles: ${PROMOTABLE_ROLES.join(' | ')}`);
  process.exit(1);
}

async function main(): Promise<void> {
  if (isProduction) {
    usage('grant:role is a development tool and refuses to run with NODE_ENV=production.');
  }

  const email = readFlag('email')?.trim().toLowerCase();
  const role = readFlag('role')?.trim().toUpperCase();

  if (!email) usage('An --email is required.');
  if (!role || !(PROMOTABLE_ROLES as readonly string[]).includes(role)) {
    usage('A valid --role is required.');
  }

  await connectDatabase();

  try {
    const user = await UserModel.findOne({ email }).exec();

    if (!user) {
      usage(`No account exists for ${email}. Register through the app first, then promote it.`);
    }

    if (user.role === role) {
      // Idempotent: re-running changes nothing.
      logger.info(`${email} is already ${role}. Nothing to do.`);
      return;
    }

    const previousRole = user.role;
    user.role = role as PromotableRole;
    await user.save();

    logger.info(`${email}: ${previousRole} → ${role}.`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  logger.error(`grant:role failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
