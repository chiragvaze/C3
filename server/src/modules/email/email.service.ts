import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { FileOutboxTransport } from './transports/fileTransport.js';
import { SmtpTransport } from './transports/smtpTransport.js';
import type { EmailTransport } from './email.types.js';

/**
 * Transactional email for authentication flows.
 *
 * `MAIL_TRANSPORT` selects the implementation (docs/PRD.md §50): `file` for
 * local development, `smtp` for production, added in Phase 16. Nothing above
 * this selection point needs to know which one is active.
 */

let transport: EmailTransport | undefined;

function getTransport(): EmailTransport {
  if (!transport) {
    transport = env.MAIL_TRANSPORT === 'smtp' ? new SmtpTransport() : new FileOutboxTransport();
  }
  return transport;
}

/** Test seam. */
export function setEmailTransport(custom: EmailTransport | undefined): void {
  transport = custom;
}

function buildUrl(pathname: string, token: string): string {
  const url = new URL(pathname, env.CLIENT_URL);
  url.searchParams.set('token', token);
  return url.toString();
}

export async function sendVerificationEmail(to: string, rawToken: string): Promise<void> {
  const link = buildUrl('/verify-email', rawToken);
  const hours = env.EMAIL_VERIFICATION_TTL_HOURS;

  await getTransport().send({
    to,
    subject: 'Verify your Core Coding Club account',
    text:
      `Welcome to Core Coding Club.\n\n` +
      `Confirm your college email address by opening the link below:\n${link}\n\n` +
      `This link can be used once and expires in ${hours} hours.\n\n` +
      `If you did not create a Core Coding Club account, you can ignore this message.`,
    html:
      `<p>Welcome to Core Coding Club.</p>` +
      `<p>Confirm your college email address:</p>` +
      `<p><a href="${link}">Verify my email</a></p>` +
      `<p>This link can be used once and expires in ${hours} hours.</p>` +
      `<p>If you did not create a Core Coding Club account, you can ignore this message.</p>`,
  });
}

export async function sendPasswordResetEmail(to: string, rawToken: string): Promise<void> {
  const link = buildUrl('/reset-password', rawToken);
  const minutes = env.PASSWORD_RESET_TTL_MINUTES;

  await getTransport().send({
    to,
    subject: 'Reset your Core Coding Club password',
    text:
      `A password reset was requested for your Core Coding Club account.\n\n` +
      `Choose a new password using the link below:\n${link}\n\n` +
      `This link can be used once and expires in ${minutes} minutes.\n\n` +
      `If you did not request this, no action is needed — your password is unchanged.`,
    html:
      `<p>A password reset was requested for your Core Coding Club account.</p>` +
      `<p><a href="${link}">Choose a new password</a></p>` +
      `<p>This link can be used once and expires in ${minutes} minutes.</p>` +
      `<p>If you did not request this, no action is needed — your password is unchanged.</p>`,
  });
}

/**
 * Email delivery must not break the request it belongs to.
 *
 * Registration and password-reset responses are deliberately identical whether
 * or not delivery succeeded, so a transport outage cannot be used to probe for
 * registered accounts.
 */
export async function sendQuietly(task: Promise<void>, context: string): Promise<void> {
  try {
    await task;
  } catch (error) {
    logger.error(
      `Failed to send ${context} email: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
