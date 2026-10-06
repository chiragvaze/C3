import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { generateToken } from '../../utils/tokens.js';
import type { UserDocument } from '../users/user.model.js';
import * as userRepository from '../users/user.repository.js';
import * as tokenRepository from './authToken.repository.js';
import type { AuthTokenType } from './authToken.model.js';
import {
  sendPasswordResetEmail,
  sendQuietly,
  sendVerificationEmail,
} from '../email/email.service.js';
import {
  enqueueAuthEmail,
  isJobQueueEnabled,
  type AuthEmailJobData,
  type AuthEmailKind,
} from '../../jobs/queues.js';

/**
 * Verification and password-reset emails (docs/USER-FLOWS.md §2, §5;
 * docs/SCALABILITY.md, Phase 3).
 *
 * The raw token exists only in memory and in the email itself; MongoDB holds
 * its SHA-256 digest (docs/SECURITY.md §4). It therefore cannot travel through
 * a queue — Redis would then hold live, usable links. Instead, with the job
 * queue enabled the request queues `{ userId, kind }` and the *worker* issues
 * the token at the moment it sends.
 *
 * Issuing invalidates every earlier unused token of the same kind, exactly as
 * before. A retried job issues again, so after any number of attempts the
 * only valid link is the one in the most recent email.
 */

const TOKEN_TYPE: Record<AuthEmailKind, AuthTokenType> = {
  verification: 'EMAIL_VERIFICATION',
  'password-reset': 'PASSWORD_RESET',
};

const CONTEXT: Record<AuthEmailKind, string> = {
  verification: 'verification',
  'password-reset': 'password reset',
};

function minutesFromNow(minutes: number): Date {
  return new Date(Date.now() + minutes * 60 * 1000);
}

function tokenLifetimeMinutes(kind: AuthEmailKind): number {
  return kind === 'verification'
    ? env.EMAIL_VERIFICATION_TTL_HOURS * 60
    : env.PASSWORD_RESET_TTL_MINUTES;
}

/** Invalidate older links of this kind and store the digest of a new one. Returns the raw token. */
async function issueToken(user: UserDocument, kind: AuthEmailKind): Promise<string> {
  const type = TOKEN_TYPE[kind];

  // Any earlier link stops working as soon as a new one is issued.
  await tokenRepository.invalidateTokensForUser(user._id, type);

  const { rawToken, tokenHash } = generateToken();
  await tokenRepository.createAuthToken({
    userId: user._id,
    type,
    tokenHash,
    expiresAt: minutesFromNow(tokenLifetimeMinutes(kind)),
  });

  return rawToken;
}

function deliver(user: UserDocument, kind: AuthEmailKind, rawToken: string): Promise<void> {
  return kind === 'verification'
    ? sendVerificationEmail(user.email, rawToken)
    : sendPasswordResetEmail(user.email, rawToken);
}

/**
 * Called by the API after registration or a password-reset request.
 *
 * Queue enabled: resolves once the job is *queued* — nothing here claims the
 * email was delivered. If the queue cannot be reached the email is sent
 * inline instead, so an outage never loses it.
 *
 * Queue disabled: the original behaviour, unchanged — issue the token, send,
 * and never let a delivery failure fail the request (the response must not
 * reveal whether an address has an account, docs/SECURITY.md §4).
 */
export async function requestAuthEmail(user: UserDocument, kind: AuthEmailKind): Promise<void> {
  if (isJobQueueEnabled()) {
    if (await enqueueAuthEmail({ userId: user.id as string, kind })) return;
    logger.warn(`Email queue unavailable; sending the ${CONTEXT[kind]} email inline.`);
  }

  const rawToken = await issueToken(user, kind);
  await sendQuietly(deliver(user, kind, rawToken), CONTEXT[kind]);
}

/** What a processed email job did. */
export type AuthEmailJobOutcome =
  { status: 'sent' } | { status: 'skipped'; reason: 'user-not-found' | 'not-eligible' };

/**
 * Whether the email still makes sense when the job runs. State may have moved
 * on since the request: the address was verified in the meantime, or the
 * account was archived.
 */
function isEligible(user: UserDocument, kind: AuthEmailKind): boolean {
  if (user.accountStatus !== 'ACTIVE') return false;
  return kind === 'verification' ? !user.emailVerified : true;
}

/**
 * The worker's side: load the user, re-check eligibility, issue a fresh token
 * and send. Throws when delivery fails so the queue retries; the token issued
 * for a failed attempt is invalidated by the next attempt's.
 */
export async function processAuthEmailJob(data: AuthEmailJobData): Promise<AuthEmailJobOutcome> {
  const user = await userRepository.findById(data.userId);
  if (!user) return { status: 'skipped', reason: 'user-not-found' };
  if (!isEligible(user, data.kind)) return { status: 'skipped', reason: 'not-eligible' };

  const rawToken = await issueToken(user, data.kind);
  await deliver(user, data.kind, rawToken);
  return { status: 'sent' };
}
