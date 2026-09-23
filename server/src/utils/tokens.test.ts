import { describe, expect, it } from 'vitest';
import { generateToken, hashToken, tokenHashesMatch } from './tokens.js';

/**
 * Unit coverage of the one-time-token primitives (docs/SECURITY.md §4;
 * Phase 14). Pure crypto — no reason to round-trip these through HTTP and a
 * database to prove they behave correctly.
 */

describe('generateToken', () => {
  it('returns a raw token and its hash, and they are not the same string', () => {
    const { rawToken, tokenHash } = generateToken();
    expect(rawToken).not.toBe(tokenHash);
    expect(rawToken.length).toBeGreaterThan(0);
  });

  it('the returned hash is exactly hashToken(rawToken)', () => {
    const { rawToken, tokenHash } = generateToken();
    expect(tokenHash).toBe(hashToken(rawToken));
  });

  it('produces a URL-safe raw token (base64url — no +, / or = padding)', () => {
    const { rawToken } = generateToken();
    expect(rawToken).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('produces a 64-character lowercase hex digest', () => {
    const { tokenHash } = generateToken();
    expect(tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('never repeats across calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      seen.add(generateToken().rawToken);
    }
    expect(seen.size).toBe(50);
  });
});

describe('hashToken', () => {
  it('is deterministic', () => {
    expect(hashToken('same-input')).toBe(hashToken('same-input'));
  });

  it('is sensitive to every character', () => {
    expect(hashToken('input-a')).not.toBe(hashToken('input-b'));
  });

  it('produces output unrelated in length to the input', () => {
    expect(hashToken('x').length).toBe(64);
    expect(hashToken('x'.repeat(500)).length).toBe(64);
  });
});

describe('tokenHashesMatch', () => {
  it('returns true for two hashes of the same raw token', () => {
    const { rawToken } = generateToken();
    expect(tokenHashesMatch(hashToken(rawToken), hashToken(rawToken))).toBe(true);
  });

  it('returns false for hashes of different tokens', () => {
    expect(tokenHashesMatch(hashToken('one'), hashToken('two'))).toBe(false);
  });

  it('returns false rather than throwing on mismatched lengths', () => {
    expect(tokenHashesMatch('ab', 'abcd')).toBe(false);
    expect(tokenHashesMatch('', hashToken('x'))).toBe(false);
  });

  it('returns false for two empty strings rather than treating them as equal', () => {
    expect(tokenHashesMatch('', '')).toBe(false);
  });

  it('returns false for a non-hex string rather than throwing', () => {
    expect(tokenHashesMatch('not-hex-zz', hashToken('x'))).toBe(false);
  });
});
