import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * One-time tokens for email verification and password reset
 * (docs/SECURITY.md §4).
 *
 * The raw token is sent to the user's inbox and never persisted or logged;
 * only its SHA-256 digest is stored, so a database leak does not yield usable
 * tokens.
 */
const TOKEN_BYTES = 32;

export interface GeneratedToken {
  /** Sent to the user. Never store or log this value. */
  rawToken: string;
  /** Safe to persist. */
  tokenHash: string;
}

export function generateToken(): GeneratedToken {
  const rawToken = randomBytes(TOKEN_BYTES).toString('base64url');
  return { rawToken, tokenHash: hashToken(rawToken) };
}

/**
 * SHA-256 is appropriate here (unlike for passwords): the input is 256 bits of
 * CSPRNG output, so brute force is infeasible and a slow KDF is unnecessary.
 */
export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

/** Constant-time comparison of two hex digests. */
export function tokenHashesMatch(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, 'hex');
  const bufferB = Buffer.from(b, 'hex');
  if (bufferA.length !== bufferB.length || bufferA.length === 0) return false;
  return timingSafeEqual(bufferA, bufferB);
}
