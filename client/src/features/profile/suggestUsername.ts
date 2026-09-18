/**
 * Derive a username suggestion from a person's name (docs/PRD.md §7.3).
 *
 * Purely a convenience for the registration form — the user can edit it, and
 * the server remains the only authority on format, reserved words and
 * uniqueness.
 */
export function suggestUsername(fullName: string): string {
  const parts = fullName
    .toLowerCase()
    .normalize('NFD')
    // Strip diacritics so "José" suggests "jose".
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((part) => part.length > 0);

  if (parts.length === 0) return '';

  return parts
    .join('.')
    .slice(0, 30)
    .replace(/^[^a-z0-9]+/, '')
    .replace(/[^a-z0-9]+$/, '');
}
