import { randomBytes } from 'node:crypto';

/**
 * Slug generation.
 *
 * The documentation requires a unique `slug` on every article
 * (docs/DATABASE.md §3, §16) but does not define how one is derived. A slug is
 * built from the title and given a short random suffix, which keeps the unique
 * index satisfied without a read-then-write race on "is this slug free".
 *
 * Slugs are only regenerated while an article is still a DRAFT, so a published
 * URL stays stable (docs/PRD.md §23.3).
 */

const MAX_BASE_LENGTH = 80;
const FALLBACK_BASE = 'untitled';

export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_BASE_LENGTH)
    .replace(/-+$/g, '');

  return base.length > 0 ? base : FALLBACK_BASE;
}

/** Title-derived slug plus a short random suffix for uniqueness. */
export function buildSlug(title: string): string {
  return `${slugifyTitle(title)}-${randomBytes(4).toString('hex')}`;
}
