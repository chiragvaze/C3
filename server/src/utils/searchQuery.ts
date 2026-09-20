const REGEX_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g;

/**
 * Escape every regex metacharacter in caller-supplied search text.
 *
 * Shared by `discovery` and `users` search: `q` reaches MongoDB inside a
 * `RegExp`, never as a raw pattern, so a search for `a.b` or `$where` matches
 * those literal characters instead of being interpreted as an expression
 * (docs/SECURITY.md §16, Phase 9 decision BD-3).
 */
export function escapeRegExp(value: string): string {
  return value.replace(REGEX_SPECIAL_CHARS, '\\$&');
}

/** A case-insensitive "contains" match built from escaped, trusted input. */
export function containsPattern(value: string): RegExp {
  return new RegExp(escapeRegExp(value), 'i');
}
