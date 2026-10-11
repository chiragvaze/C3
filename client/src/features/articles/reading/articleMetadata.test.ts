import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePageMetadata } from '../../../hooks/usePageMetadata';
import type { ArticleBySlugResponse, ArticleEditorial } from '../article.types';
import { DEFAULT_SHARE_IMAGE, articleMetadata } from './articleMetadata';

/**
 * Article page metadata (docs/UI-UX.md §5): public tags only for a published
 * article, nothing of an unpublished article's text in description or
 * sharing tags, and every change undone when the page goes away.
 */

function response(
  overrides: Partial<ArticleBySlugResponse['article']> = {},
  editorial: ArticleEditorial | null = null,
): ArticleBySlugResponse {
  return {
    article: {
      id: 'a1',
      title: 'Understanding Event Loops',
      slug: 'understanding-event-loops-1a2b3c4d',
      category: null,
      tags: [],
      author: {
        id: 'u1',
        fullName: 'Ada Author',
        username: 'ada',
        profilePhoto: null,
        isFormerMember: false,
      },
      publishedAt: '2026-10-01T10:00:00.000Z',
      excerpt: 'How JavaScript schedules work, explained with diagrams.',
      previewImageUrl: null,
      isFeatured: false,
      engagement: { likes: 0, comments: 0, reposts: 0 },
      viewer: null,
      content: null,
      ...overrides,
    } as ArticleBySlugResponse['article'],
    editorial,
  };
}

function editorial(status: ArticleEditorial['status']): ArticleEditorial {
  return { status } as ArticleEditorial;
}

describe('articleMetadata', () => {
  it('describes a published article with its title, excerpt, canonical URL and image', () => {
    const metadata = articleMetadata({
      status: 'ready',
      data: response({ previewImageUrl: 'https://res.cloudinary.com/demo/image/upload/a.png' }),
    });

    expect(metadata).toEqual({
      title: 'Understanding Event Loops',
      description: 'How JavaScript schedules work, explained with diagrams.',
      canonicalPath: '/articles/understanding-event-loops-1a2b3c4d',
      image: 'https://res.cloudinary.com/demo/image/upload/a.png',
      imageAlt: 'Understanding Event Loops',
      type: 'article',
    });
  });

  it('treats the author’s own view of a published article the same way', () => {
    const metadata = articleMetadata({
      status: 'ready',
      data: response({}, editorial('PUBLISHED')),
    });
    expect(metadata.canonicalPath).toBe('/articles/understanding-event-loops-1a2b3c4d');
    expect(metadata.noIndex).toBeUndefined();
  });

  it('falls back to the site image and a byline when there is no image or excerpt', () => {
    const metadata = articleMetadata({
      status: 'ready',
      data: response({ excerpt: '  ', previewImageUrl: 'http://insecure.example/x.png' }),
    });
    expect(metadata.image).toBe(DEFAULT_SHARE_IMAGE);
    expect(metadata.description).toBe(
      'Understanding Event Loops by Ada Author, on Core Coding Club.',
    );
  });

  it('clips a long excerpt to a search-snippet length at a word boundary', () => {
    const excerpt = 'word '.repeat(80);
    const { description } = articleMetadata({ status: 'ready', data: response({ excerpt }) });
    expect(description?.length).toBeLessThanOrEqual(160);
    expect(description?.endsWith('…')).toBe(true);
    expect(description).not.toMatch(/\s…$/);
  });

  it.each(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'SCHEDULED', 'UNPUBLISHED'] as const)(
    'keeps a %s article out of search and out of the sharing tags',
    (status) => {
      const metadata = articleMetadata({
        status: 'ready',
        data: response({ excerpt: 'Private draft text.' }, editorial(status)),
      });

      expect(metadata.noIndex).toBe(true);
      expect(metadata.title).toMatch(/^Understanding Event Loops \(.+\)$/);
      expect(metadata.description).toBeUndefined();
      expect(metadata.canonicalPath).toBeUndefined();
      expect(metadata.image).toBeUndefined();
      expect(JSON.stringify(metadata)).not.toContain('Private draft text');
    },
  );

  it('marks missing and failed articles as not indexable', () => {
    expect(articleMetadata({ status: 'missing' })).toEqual({
      title: 'Article not found',
      noIndex: true,
    });
    expect(articleMetadata({ status: 'error' })).toEqual({
      title: 'Article unavailable',
      noIndex: true,
    });
    expect(articleMetadata({ status: 'loading' })).toEqual({ title: null });
  });
});

describe('usePageMetadata', () => {
  const DEFAULT_HEAD = `
    <meta name="description" content="Site description" />
    <meta property="og:title" content="Core Coding Club" />
    <meta property="og:description" content="Site description" />
    <meta property="og:image" content="/og-image.png" />
    <meta name="twitter:title" content="Core Coding Club" />`;

  beforeEach(() => {
    document.head.innerHTML = DEFAULT_HEAD;
    document.title = 'Core Coding Club';
  });

  afterEach(() => {
    document.head.innerHTML = '';
  });

  const content = (selector: string) =>
    document.head.querySelector(selector)?.getAttribute('content') ?? null;

  it('applies a published article’s tags and restores the defaults afterwards', () => {
    const metadata = articleMetadata({ status: 'ready', data: response() });
    const { unmount } = renderHook(() => {
      usePageMetadata(metadata);
    });

    expect(document.title).toBe('Understanding Event Loops · Core Coding Club');
    expect(content('meta[name="description"]')).toBe(
      'How JavaScript schedules work, explained with diagrams.',
    );
    expect(content('meta[property="og:title"]')).toBe('Understanding Event Loops');
    expect(content('meta[property="og:type"]')).toBe('article');
    expect(content('meta[property="og:url"]')).toBe(
      `${window.location.origin}/articles/understanding-event-loops-1a2b3c4d`,
    );
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${window.location.origin}/articles/understanding-event-loops-1a2b3c4d`,
    );
    expect(content('meta[property="og:image"]')).toBe(`${window.location.origin}/og-image.png`);
    expect(content('meta[name="robots"]')).toBeNull();

    unmount();

    expect(document.title).toBe('Core Coding Club');
    expect(content('meta[name="description"]')).toBe('Site description');
    expect(content('meta[property="og:title"]')).toBe('Core Coding Club');
    expect(content('meta[property="og:image"]')).toBe('/og-image.png');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelector('meta[property="og:type"]')).toBeNull();
  });

  it('gives an unpublished article noindex and leaves the public tags alone', () => {
    const metadata = articleMetadata({
      status: 'ready',
      data: response({ excerpt: 'Private draft text.' }, editorial('DRAFT')),
    });
    const { unmount } = renderHook(() => {
      usePageMetadata(metadata);
    });

    expect(document.title).toBe('Understanding Event Loops (Draft) · Core Coding Club');
    expect(content('meta[name="robots"]')).toBe('noindex');
    expect(content('meta[name="description"]')).toBe('Site description');
    expect(content('meta[property="og:title"]')).toBe('Core Coding Club');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.innerHTML).not.toContain('Private draft text');

    unmount();
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });
});
