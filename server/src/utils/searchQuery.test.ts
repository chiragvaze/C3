import { describe, expect, it } from 'vitest';
import { containsPattern, escapeRegExp } from './searchQuery.js';

/**
 * Unit coverage of the regex-injection guard (docs/SECURITY.md §16, Phase 9
 * decision BD-3; Phase 14).
 *
 * This one function is what stands between user-supplied search text and a
 * MongoDB `RegExp` filter across `discovery` and `users` search — worth
 * proving directly against every metacharacter, not only through the two
 * HTTP endpoints that happen to call it.
 */

describe('escapeRegExp', () => {
  it.each(['.', '*', '+', '?', '^', '$', '{', '}', '(', ')', '|', '[', ']', '\\'])(
    'escapes the metacharacter %s',
    (char) => {
      const escaped = escapeRegExp(char);
      // The escaped form, compiled as a pattern, matches only the literal
      // character — not "any character" or an empty/invalid pattern.
      expect(new RegExp(escaped).test(char)).toBe(true);
      expect(new RegExp(escaped).test('x')).toBe(false);
    },
  );

  it('leaves ordinary letters, digits and spaces untouched', () => {
    expect(escapeRegExp('hello world 123')).toBe('hello world 123');
  });

  it('neutralises a would-be "match everything" pattern', () => {
    const escaped = escapeRegExp('.*');
    expect(new RegExp(escaped).test('.*')).toBe(true);
    expect(new RegExp(escaped).test('anything at all')).toBe(false);
  });

  it('neutralises an alternation attempt', () => {
    const escaped = escapeRegExp('a|b');
    expect(new RegExp(escaped).test('a|b')).toBe(true);
    expect(new RegExp(escaped).test('a')).toBe(false);
    expect(new RegExp(escaped).test('b')).toBe(false);
  });

  it('never produces a value that throws when compiled', () => {
    const adversarial = [
      '(((((',
      ')))))',
      '[unterminated',
      '\\',
      '$where: sleep(1000)',
      'a{99999999}',
    ];
    for (const input of adversarial) {
      expect(() => new RegExp(escapeRegExp(input))).not.toThrow();
    }
  });

  it('round-trips: escaping then matching finds the original literal string', () => {
    const tricky = 'C++ & Node.js (v20)';
    const pattern = new RegExp(escapeRegExp(tricky));
    expect(pattern.test(`prefix ${tricky} suffix`)).toBe(true);
  });
});

describe('containsPattern', () => {
  it('builds a case-insensitive "contains" match', () => {
    const pattern = containsPattern('Node');
    expect(pattern.test('nodejs')).toBe(true);
    expect(pattern.test('NODEJS')).toBe(true);
    expect(pattern.test('unrelated')).toBe(false);
  });

  it('treats regex metacharacters in the input as literal text', () => {
    const pattern = containsPattern('$where');
    expect(pattern.test('the $where clause')).toBe(true);
    expect(pattern.test('anything')).toBe(false);
  });

  it('does not anchor — matches anywhere in the string', () => {
    const pattern = containsPattern('mid');
    expect(pattern.test('a-middle-word')).toBe(true);
  });
});
