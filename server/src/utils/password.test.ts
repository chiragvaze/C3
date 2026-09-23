import { describe, expect, it } from 'vitest';
import { hashPassword, simulatePasswordVerification, verifyPassword } from './password.js';

/**
 * Unit coverage of password hashing (docs/SECURITY.md §2; Phase 14).
 *
 * Uses the real Argon2id implementation rather than a mock — a mock would
 * prove nothing about whether a hash it produced can actually be verified.
 * Kept to a handful of real hash operations because each one is deliberately
 * expensive (19 MiB / timeCost 2), by design.
 */

describe('hashPassword / verifyPassword', () => {
  it('verifies a password against its own hash', async () => {
    const hash = await hashPassword('CorrectHorse123');
    await expect(verifyPassword(hash, 'CorrectHorse123')).resolves.toBe(true);
  });

  it('rejects the wrong password against a real hash', async () => {
    const hash = await hashPassword('CorrectHorse123');
    await expect(verifyPassword(hash, 'WrongPassword456')).resolves.toBe(false);
  });

  it('never stores the plaintext inside the encoded hash', async () => {
    const hash = await hashPassword('CorrectHorse123');
    expect(hash).not.toContain('CorrectHorse123');
  });

  it('produces a self-describing Argon2id-encoded hash', async () => {
    const hash = await hashPassword('CorrectHorse123');
    expect(hash).toMatch(/^\$argon2id\$/);
  });

  it('produces a different hash for the same password on every call (fresh salt)', async () => {
    const [first, second] = await Promise.all([
      hashPassword('SamePassword789'),
      hashPassword('SamePassword789'),
    ]);
    expect(first).not.toBe(second);
    // Both must still verify — the difference is the salt, not the outcome.
    await expect(verifyPassword(first, 'SamePassword789')).resolves.toBe(true);
    await expect(verifyPassword(second, 'SamePassword789')).resolves.toBe(true);
  });

  it('returns false rather than throwing for a malformed hash', async () => {
    await expect(verifyPassword('not-a-real-hash', 'anything')).resolves.toBe(false);
    await expect(verifyPassword('', 'anything')).resolves.toBe(false);
  });

  it('is case-sensitive', async () => {
    const hash = await hashPassword('CaseSensitive1');
    await expect(verifyPassword(hash, 'casesensitive1')).resolves.toBe(false);
  });
});

describe('simulatePasswordVerification', () => {
  it('resolves without throwing for an unknown-account timing placeholder', async () => {
    await expect(simulatePasswordVerification('whatever-a-caller-typed')).resolves.toBeUndefined();
  });

  it('actually performs Argon2 work rather than returning instantly', async () => {
    // A loose floor, not a comparison against another timing — comparing two
    // independent timings against each other is exactly the kind of flaky
    // assertion this phase warns against. The property that matters is that
    // this does real ~19 MiB Argon2id work rather than short-circuiting; an
    // instant no-op would be well under a millisecond, not merely fast.
    const start = performance.now();
    await simulatePasswordVerification('wrong-guess');
    const duration = performance.now() - start;

    expect(duration).toBeGreaterThan(1);
  });
});
