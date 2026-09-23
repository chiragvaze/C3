import { describe, expect, it } from 'vitest';
import { buildSlug, slugifyTitle } from './slug.js';

/**
 * Unit coverage of slug generation (docs/DATABASE.md §3, §16; Phase 14).
 *
 * Pure string transformation — no reason to involve a database to prove it.
 */

describe('slugifyTitle', () => {
  it('lower-cases and hyphenates words', () => {
    expect(slugifyTitle('Hello World')).toBe('hello-world');
  });

  it('strips punctuation rather than hyphenating it', () => {
    expect(slugifyTitle("Reviewer's Guide: Do & Don't!")).toBe('reviewer-s-guide-do-don-t');
  });

  it('collapses runs of non-alphanumeric characters into one hyphen', () => {
    expect(slugifyTitle('Too    Many---Spaces')).toBe('too-many-spaces');
  });

  it('trims leading and trailing hyphens', () => {
    expect(slugifyTitle('   --Leading and trailing--   ')).toBe('leading-and-trailing');
  });

  it('removes diacritics rather than dropping the whole character', () => {
    expect(slugifyTitle('Café Résumé')).toBe('cafe-resume');
  });

  it('keeps digits', () => {
    expect(slugifyTitle('Top 10 Algorithms of 2024')).toBe('top-10-algorithms-of-2024');
  });

  it('falls back to "untitled" when nothing alphanumeric survives', () => {
    expect(slugifyTitle('!!!')).toBe('untitled');
    expect(slugifyTitle('')).toBe('untitled');
    expect(slugifyTitle('   ')).toBe('untitled');
    expect(slugifyTitle('日本語')).toBe('untitled');
  });

  it('caps the base at 80 characters without leaving a trailing hyphen', () => {
    const longTitle = 'word '.repeat(40).trim(); // far past the 80-char cap
    const slug = slugifyTitle(longTitle);

    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug.startsWith('-')).toBe(false);
  });

  it('is deterministic for the same input', () => {
    expect(slugifyTitle('Deterministic Title')).toBe(slugifyTitle('Deterministic Title'));
  });
});

describe('buildSlug', () => {
  it('appends an 8-hex-character suffix to the slugified title', () => {
    const slug = buildSlug('My Article');
    expect(slug).toMatch(/^my-article-[a-f0-9]{8}$/);
  });

  it('produces a different slug on every call, even for the same title', () => {
    const first = buildSlug('Same Title');
    const second = buildSlug('Same Title');
    expect(first).not.toBe(second);
  });

  it('falls back to "untitled-<suffix>" for a title with no usable characters', () => {
    expect(buildSlug('???')).toMatch(/^untitled-[a-f0-9]{8}$/);
  });

  it('produces a URL-safe result: lowercase letters, digits and hyphens only', () => {
    const slug = buildSlug('Wild Title!! With $ymbols & Spaces___');
    expect(slug).toMatch(/^[a-z0-9-]+$/);
  });
});
