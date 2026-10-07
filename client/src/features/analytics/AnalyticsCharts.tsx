import { Link } from 'react-router-dom';
import type { AnalyticsRow } from './analytics.types';
import { MetricBar } from './MetricBar';
import { countLabel } from './countLabel';

/**
 * The three visualisations on "My analytics", each answering one question
 * from the author's own rows (`GET /me/analytics`), with no estimation:
 *
 * - `EngagementChart` — which recent articles do readers interact with?
 * - `TopContent` — which articles are read most?
 * - `PublishingActivity` — how steadily am I publishing?
 *
 * Bars are CSS (`transform: scaleX/scaleY` on plain elements), so there is no
 * chart library and nothing to load. Every chart is decoration over a text
 * equivalent: each bar's figures are in its label or in a visually hidden
 * table, so nothing is conveyed by length alone.
 */

const SERIES = [
  { key: 'likes', label: 'Likes', className: 'bg-accent' },
  { key: 'comments', label: 'Comments', className: 'bg-signal' },
  { key: 'reposts', label: 'Reposts', className: 'bg-positive' },
] as const;

export function EngagementChart({ rows }: { rows: AnalyticsRow[] }) {
  const recent = rows.slice(0, 8);
  const max = Math.max(1, ...recent.map((row) => row.likes + row.comments + row.reposts));

  return (
    <div className="space-y-4">
      <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {SERIES.map((series) => (
          <li key={series.key} className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-sm ${series.className}`} />
            {series.label}
          </li>
        ))}
      </ul>

      <ol className="space-y-3">
        {recent.map((row) => {
          const total = row.likes + row.comments + row.reposts;
          return (
            <li
              key={row.id}
              className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_3rem] sm:gap-4"
            >
              <Link
                to={`/articles/${encodeURIComponent(row.slug)}`}
                className="col-span-2 truncate text-sm text-ink transition-colors hover:text-accent sm:col-span-1"
              >
                {row.title}
              </Link>
              <span
                aria-hidden="true"
                className="flex h-2.5 overflow-hidden rounded-full bg-subtle"
              >
                <span className="flex h-full" style={{ width: `${String((total / max) * 100)}%` }}>
                  {SERIES.map((series) =>
                    row[series.key] > 0 ? (
                      <span
                        key={series.key}
                        className={`h-full ${series.className}`}
                        style={{
                          width: `${String((row[series.key] / Math.max(1, total)) * 100)}%`,
                        }}
                      />
                    ) : null,
                  )}
                </span>
              </span>
              <span className="font-mono text-xs text-muted tabular-nums sm:text-right">
                <span className="sr-only">
                  {countLabel(row.likes, 'like')}, {countLabel(row.comments, 'comment')},{' '}
                  {countLabel(row.reposts, 'repost')}; total{' '}
                </span>
                {total}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function TopContent({ rows }: { rows: AnalyticsRow[] }) {
  const ranked = [...rows].sort((a, b) => b.views - a.views || b.likes - a.likes).slice(0, 5);
  const max = ranked[0]?.views ?? 0;

  return (
    <ol className="divide-y divide-line">
      {ranked.map((row, index) => (
        <li key={row.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
          <span className="w-6 shrink-0 font-mono text-xs text-faint tabular-nums">
            {String(index + 1).padStart(2, '0')}
          </span>
          <span className="min-w-0 flex-1">
            <Link
              to={`/articles/${encodeURIComponent(row.slug)}`}
              className="block truncate text-sm font-medium text-ink transition-colors hover:text-accent"
            >
              {row.title}
            </Link>
            <span className="text-xs text-faint">
              {countLabel(row.likes, 'like')} · {countLabel(row.comments, 'comment')}
            </span>
          </span>
          <span className="shrink-0 text-sm">
            <span className="sr-only">Views: </span>
            <MetricBar value={row.views} max={max} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Articles published per month over the last twelve months. */
export function PublishingActivity({ rows, now }: { rows: AnalyticsRow[]; now: Date }) {
  const months = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    return { year: date.getFullYear(), month: date.getMonth(), date, count: 0 };
  });

  for (const row of rows) {
    if (!row.publishedAt) continue;
    const published = new Date(row.publishedAt);
    const bucket = months.find(
      (entry) => entry.year === published.getFullYear() && entry.month === published.getMonth(),
    );
    if (bucket) bucket.count += 1;
  }

  const max = Math.max(1, ...months.map((entry) => entry.count));
  const total = months.reduce((sum, entry) => sum + entry.count, 0);

  return (
    <figure className="space-y-3">
      <div aria-hidden="true" className="flex h-32 items-end gap-1.5 sm:gap-2.5">
        {months.map((entry) => (
          <div
            key={`${String(entry.year)}-${String(entry.month)}`}
            className="flex h-full flex-1 flex-col justify-end gap-1.5"
          >
            <span className="text-center font-mono text-[0.625rem] text-muted tabular-nums">
              {entry.count > 0 ? entry.count : ''}
            </span>
            <span
              className={`block w-full rounded-t-md ${
                entry.count > 0 ? 'bg-linear-to-t from-brand to-accent' : 'bg-subtle'
              }`}
              style={{ height: entry.count > 0 ? `${String((entry.count / max) * 100)}%` : '3px' }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex gap-1.5 sm:gap-2.5">
        {months.map((entry) => (
          <span
            key={`label-${String(entry.year)}-${String(entry.month)}`}
            className="flex-1 text-center font-mono text-[0.5625rem] text-faint uppercase"
          >
            {entry.date.toLocaleDateString(undefined, { month: 'narrow' })}
          </span>
        ))}
      </div>
      <figcaption className="text-xs text-muted">
        {total} {total === 1 ? 'article' : 'articles'} published in the last twelve months.
        <span className="sr-only">
          {' '}
          {months
            .filter((entry) => entry.count > 0)
            .map(
              (entry) =>
                `${entry.date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}: ${String(entry.count)}`,
            )
            .join('; ')}
        </span>
      </figcaption>
    </figure>
  );
}
