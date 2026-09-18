import { hash, verify, type Algorithm, type Options } from '@node-rs/argon2';

/**
 * Password hashing with Argon2id (docs/SECURITY.md §2).
 *
 * Plaintext passwords are never stored, logged, or returned. The encoded hash
 * embeds its own algorithm, parameters and salt, so these costs can be raised
 * later without invalidating existing hashes.
 */

// `Algorithm.Argon2id`. Inlined because `verbatimModuleSyntax` forbids reading
// values from an ambient const enum.
const ARGON2ID = 2 as Algorithm;

const HASH_OPTIONS: Options = {
  algorithm: ARGON2ID,
  memoryCost: 19_456, // 19 MiB — OWASP minimum recommendation for Argon2id.
  timeCost: 2,
  parallelism: 1,
};

/**
 * A precomputed hash used to keep timing roughly constant when an account does
 * not exist, so login cannot be used to enumerate registered addresses.
 */
let dummyHashPromise: Promise<string> | undefined;

export function hashPassword(plainPassword: string): Promise<string> {
  return hash(plainPassword, HASH_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  plainPassword: string,
): Promise<boolean> {
  try {
    // No options: the parameters are read from the encoded hash itself, which
    // is what lets older hashes keep verifying after a cost change.
    return await verify(passwordHash, plainPassword);
  } catch {
    // A malformed or unreadable hash is a failed verification, never a crash.
    return false;
  }
}

/**
 * Burn comparable CPU time for a non-existent account.
 *
 * Without this, "unknown email" would return measurably faster than "wrong
 * password" and leak which addresses are registered.
 */
export async function simulatePasswordVerification(plainPassword: string): Promise<void> {
  dummyHashPromise ??= hash('ccc-timing-equalisation-placeholder', HASH_OPTIONS);
  const dummyHash = await dummyHashPromise;
  await verifyPassword(dummyHash, plainPassword);
}
