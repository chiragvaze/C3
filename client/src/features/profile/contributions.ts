import type { PublicArticleSummary } from '../articles/article.types';

/**
 * Derived, read-only views of an author's public work for the profile page.
 *
 * Everything here is computed from the published articles the profile
 * endpoint already returns — publication dates, categories and tags. Nothing
 * is estimated or invented: a day with no publication is a zero, and a figure
 * that would need data the page does not have is simply not produced.
 */

export interface ContributionDay {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  count: number;
  /** False for the padding days after today in the final week. */
  inRange: boolean;
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}-${day}`;
}

/**
 * A GitHub-style grid: `weeks` columns of seven days (Sunday first), ending
 * with the week that contains `today`. Each day holds the number of articles
 * published on it.
 */
export function contributionWeeks(
  publishedAt: ReadonlyArray<string | null>,
  today: Date,
  weeks = 53,
): ContributionDay[][] {
  const counts = new Map<string, number>();
  for (const value of publishedAt) {
    if (!value) continue;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) continue;
    const key = dayKey(date);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = new Date(end);
  start.setDate(end.getDate() - end.getDay() - (weeks - 1) * 7);

  const grid: ContributionDay[][] = [];
  const cursor = new Date(start);
  for (let week = 0; week < weeks; week += 1) {
    const column: ContributionDay[] = [];
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const key = dayKey(cursor);
      column.push({ date: key, count: counts.get(key) ?? 0, inRange: cursor <= end });
      cursor.setDate(cursor.getDate() + 1);
    }
    grid.push(column);
  }
  return grid;
}

export interface TopicCount {
  name: string;
  slug: string;
  count: number;
}

/** Categories and tags across the given articles, most used first. */
export function topicsOf(articles: readonly PublicArticleSummary[]): {
  categories: TopicCount[];
  tags: TopicCount[];
} {
  const categories = new Map<string, TopicCount>();
  const tags = new Map<string, TopicCount>();

  for (const article of articles) {
    if (article.category) {
      const entry = categories.get(article.category.slug) ?? {
        name: article.category.name,
        slug: article.category.slug,
        count: 0,
      };
      entry.count += 1;
      categories.set(article.category.slug, entry);
    }
    for (const tag of article.tags) {
      const entry = tags.get(tag.slug) ?? { name: tag.name, slug: tag.slug, count: 0 };
      entry.count += 1;
      tags.set(tag.slug, entry);
    }
  }

  const byCount = (a: TopicCount, b: TopicCount) =>
    b.count - a.count || a.name.localeCompare(b.name);
  return {
    categories: [...categories.values()].sort(byCount),
    tags: [...tags.values()].sort(byCount),
  };
}
