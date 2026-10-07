import { describe, expect, it } from 'vitest';
import { contributionWeeks, topicsOf } from './contributions';
import type { PublicArticleSummary } from '../articles/article.types';

function article(
  id: string,
  category: string | null,
  tags: string[],
  publishedAt: string | null = null,
): PublicArticleSummary {
  return {
    id,
    title: id,
    slug: id,
    category: category
      ? { id: category, name: category, slug: category, description: null, displayOrder: 0 }
      : null,
    tags: tags.map((tag) => ({ id: tag, name: tag, slug: tag, usageCount: 1 })),
    author: null,
    publishedAt,
    excerpt: '',
    previewImageUrl: null,
    isFeatured: false,
    engagement: { likeCount: 0, commentCount: 0, repostCount: 0 },
    viewer: null,
  };
}

describe('contributionWeeks', () => {
  // Wednesday 7 October 2026, local time.
  const today = new Date(2026, 9, 7);

  it('builds whole weeks ending with the current one, Sunday first', () => {
    const grid = contributionWeeks([], today, 4);
    expect(grid).toHaveLength(4);
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid[0]?.[0]?.date).toBe('2026-09-13');
    expect(grid[3]?.[3]?.date).toBe('2026-10-07');
    // Thursday to Saturday of the current week have not happened yet.
    expect(grid[3]?.[4]?.inRange).toBe(false);
    expect(grid[3]?.[3]?.inRange).toBe(true);
  });

  it('counts publications per local day and ignores missing or invalid dates', () => {
    const grid = contributionWeeks(
      [
        new Date(2026, 9, 6, 9).toISOString(),
        new Date(2026, 9, 6, 18).toISOString(),
        new Date(2026, 9, 1, 12).toISOString(),
        null,
        'not a date',
      ],
      today,
      2,
    );
    const days = grid.flat();
    expect(days.find((day) => day.date === '2026-10-06')?.count).toBe(2);
    expect(days.find((day) => day.date === '2026-10-01')?.count).toBe(1);
    expect(days.reduce((sum, day) => sum + day.count, 0)).toBe(3);
  });

  it('leaves out publications older than the window', () => {
    const grid = contributionWeeks([new Date(2025, 0, 1).toISOString()], today, 2);
    expect(grid.flat().every((day) => day.count === 0)).toBe(true);
  });
});

describe('topicsOf', () => {
  it('counts categories and tags, most used first', () => {
    const { categories, tags } = topicsOf([
      article('a', 'web', ['react', 'css']),
      article('b', 'web', ['react']),
      article('c', 'ai', []),
      article('d', null, ['css', 'react']),
    ]);
    expect(categories.map((entry) => [entry.slug, entry.count])).toEqual([
      ['web', 2],
      ['ai', 1],
    ]);
    expect(tags.map((entry) => [entry.slug, entry.count])).toEqual([
      ['react', 3],
      ['css', 2],
    ]);
  });
});
