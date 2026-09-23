import { describe, expect, it } from 'vitest';
import {
  isReservedUsername,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  usernameLookupSchema,
  usernameSchema,
} from './username.validation.js';

/**
 * Unit coverage of the shared username rules (docs/PRD.md §7.3; Phase 14).
 *
 * Registration and the rename endpoint both defer to this one schema
 * (docs/CODING-RULES.md §1); a bug here would silently affect both, so it is
 * worth proving in isolation rather than only through whichever HTTP surface
 * happens to exercise a given case.
 */

describe('isReservedUsername', () => {
  it('reserves platform-implying names', () => {
    for (const name of ['admin', 'root', 'system', 'support', 'moderator']) {
      expect(isReservedUsername(name)).toBe(true);
    }
  });

  it('is case-insensitive', () => {
    expect(isReservedUsername('ADMIN')).toBe(true);
    expect(isReservedUsername('AdMiN')).toBe(true);
  });

  it('trims surrounding whitespace before checking', () => {
    expect(isReservedUsername('  admin  ')).toBe(true);
  });

  it('does not reserve an ordinary name', () => {
    expect(isReservedUsername('asha.patil')).toBe(false);
  });

  it('does not partially match — "admin2" is not "admin"', () => {
    expect(isReservedUsername('admin2')).toBe(false);
    expect(isReservedUsername('theadmin')).toBe(false);
  });
});

describe('usernameSchema', () => {
  it('accepts a normal lowercase username', () => {
    expect(usernameSchema.safeParse('asha.patil').success).toBe(true);
  });

  it('lower-cases and trims on the way in', () => {
    const result = usernameSchema.safeParse('  Asha.Patil  ');
    expect(result.success).toBe(true);
    expect(result.data).toBe('asha.patil');
  });

  it.each(['dots.ok', 'under_score', 'hy-phen', 'digits123'])(
    'accepts the documented punctuation: %s',
    (value) => {
      expect(usernameSchema.safeParse(value).success).toBe(true);
    },
  );

  it('rejects a username shorter than the minimum', () => {
    const tooShort = 'a'.repeat(USERNAME_MIN_LENGTH - 1);
    expect(usernameSchema.safeParse(tooShort).success).toBe(false);
  });

  it('accepts exactly the minimum length', () => {
    expect(usernameSchema.safeParse('a'.repeat(USERNAME_MIN_LENGTH)).success).toBe(true);
  });

  it('rejects a username longer than the maximum', () => {
    expect(usernameSchema.safeParse('a'.repeat(USERNAME_MAX_LENGTH + 1)).success).toBe(false);
  });

  it('accepts exactly the maximum length', () => {
    expect(usernameSchema.safeParse('a'.repeat(USERNAME_MAX_LENGTH)).success).toBe(true);
  });

  it('rejects a username starting or ending with punctuation', () => {
    expect(usernameSchema.safeParse('.leading').success).toBe(false);
    expect(usernameSchema.safeParse('trailing.').success).toBe(false);
    expect(usernameSchema.safeParse('-leading').success).toBe(false);
    expect(usernameSchema.safeParse('trailing-').success).toBe(false);
  });

  it('rejects whitespace, uppercase-only-after-trim rules aside, embedded in the value', () => {
    expect(usernameSchema.safeParse('has space').success).toBe(false);
  });

  it('rejects characters outside the documented set', () => {
    for (const value of ['name@host', 'name!', 'name/slash', 'name$', 'emoji😀name']) {
      expect(usernameSchema.safeParse(value).success).toBe(false);
    }
  });

  it('rejects a reserved name even when otherwise well-formed', () => {
    const result = usernameSchema.safeParse('ADMIN');
    expect(result.success).toBe(false);
  });

  it('cannot be used to smuggle an operator or object', () => {
    expect(usernameSchema.safeParse({ $ne: null }).success).toBe(false);
  });
});

describe('usernameLookupSchema', () => {
  it('accepts anything usernameSchema would accept', () => {
    expect(usernameLookupSchema.safeParse('asha.patil').success).toBe(true);
  });

  it('does NOT enforce the pattern or reserved-name rule — a lookup must not 400', () => {
    // The point of a separate lookup schema: an oddly-shaped username should
    // simply fail to resolve (404), not reject the request outright.
    expect(usernameLookupSchema.safeParse('admin').success).toBe(true);
    expect(usernameLookupSchema.safeParse('has space').success).toBe(true);
  });

  it('still rejects an empty value', () => {
    expect(usernameLookupSchema.safeParse('').success).toBe(false);
  });

  it('still bounds the length, so an oversized value cannot reach a query unchecked', () => {
    expect(usernameLookupSchema.safeParse('a'.repeat(USERNAME_MAX_LENGTH + 1)).success).toBe(false);
  });

  it('lower-cases and trims like the strict schema', () => {
    const result = usernameLookupSchema.safeParse('  MixedCase  ');
    expect(result.success).toBe(true);
    expect(result.data).toBe('mixedcase');
  });

  it('cannot be used to smuggle an operator or object', () => {
    expect(usernameLookupSchema.safeParse({ $ne: null }).success).toBe(false);
  });
});
