import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

/**
 * Session JWTs (docs/SECURITY.md §3).
 *
 * The payload deliberately carries only the user id. Role and account status
 * are read from the database on every authenticated request, so an admin
 * revoking a role or archiving an account takes effect immediately instead of
 * living on inside an already-issued token.
 */

const ALGORITHM = 'HS256';
const ISSUER = 'ccc';

export type SessionKind = 'session' | 'remember';

export interface SessionTokenPayload {
  sub: string;
  kind: SessionKind;
}

export function sessionLifetimeSeconds(kind: SessionKind): number {
  return kind === 'remember'
    ? env.REMEMBER_ME_TTL_DAYS * 24 * 60 * 60
    : env.ACCESS_TOKEN_TTL_MINUTES * 60;
}

export function signSessionToken(userId: string, kind: SessionKind): string {
  return jwt.sign({ kind }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    issuer: ISSUER,
    subject: userId,
    expiresIn: sessionLifetimeSeconds(kind),
  });
}

/** Returns the payload, or `null` if the token is missing, invalid or expired. */
export function verifySessionToken(token: string): SessionTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: [ALGORITHM],
      issuer: ISSUER,
    });

    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') return null;

    const kind: SessionKind = decoded['kind'] === 'remember' ? 'remember' : 'session';
    return { sub: decoded.sub, kind };
  } catch {
    // Invalid signature, expired, malformed — all are simply "not authenticated".
    return null;
  }
}
