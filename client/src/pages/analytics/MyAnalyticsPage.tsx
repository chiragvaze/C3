import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import * as analyticsApi from '../../features/analytics/analytics.api';
import { StatCard } from '../../features/analytics/StatCard';
import {
  EngagementChart,
  PublishingActivity,
  TopContent,
} from '../../features/analytics/AnalyticsCharts';
import type { AnalyticsRow } from '../../features/analytics/analytics.types';
import { countLabel } from '../../features/analytics/countLabel';
import { MetricBar } from '../../features/analytics/MetricBar';
import type { AuthorAnalyticsResponse } from '../../features/analytics/analytics.types';
import { ApiRequestError } from '../../services/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { StatGridSkeleton, TableSkeleton } from '../../components/ui/Skeleton';
import { buttonClass } from '../../components/ui/buttonStyles';
import { Icon } from '../../components/ui/Icon';

/**
 * "My Article Analytics" (docs/PRD.md §28, §32.1, docs/UI-UX.md §9).
 *
 * The author's own published articles only — the server resolves the owner
 * from the session. View counts appear here and nowhere public
 * (docs/PRD.md §4).
 *
 * Read top to bottom it answers four questions: how am I doing overall (the
 * headline figures), which recent articles do people interact with
 * (engagement), what is read most (top content), and how steadily am I
 * publishing (activity). The full per-article breakdown follows — a table on
 * a wide screen and a stack of cards on a narrow one.
 *
 * The charts read one larger page of the same endpoint (the author's 50 most
 * recent published articles); the API has totals and per-article figures but
 * no history, so no figure here claims a change over time it cannot show. The
 * one trend — articles published in the last 30 days — is counted from real
 * publication dates.
 */

const PAGE_SIZE = 10;
/** The endpoint's maximum page size, used for the charts. */
const OVERVIEW_SIZE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

function Panel({
  id,
  eyebrow,
  title,
  description,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <header className="space-y-1">
        <p className="font-mono text-[0.625rem] font-medium tracking-[0.14em] text-accent uppercase">
          {eyebrow}
        </p>
        <h2 id={id} className="text-lg font-semibold tracking-tight text-ink">
          {title}
        </h2>
        <p className="text-sm text-muted">{description}</p>
      </header>
      {children}
    </section>
  );
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: AuthorAnalyticsResponse }
  | { status: 'error'; message: string };

export function MyAnalyticsPage() {
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  // The chart rows: one fetch per visit, independent of the table's paging.
  const [overview, setOverview] = useState<{ rows: AnalyticsRow[]; total: number } | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    const controller = new AbortController();
    analyticsApi
      .fetchOwnAnalytics({ page: 1, limit: OVERVIEW_SIZE }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setOverview({ rows: data.articles, total: data.total });
      })
      .catch(() => {
        // The charts are an addition; the headline figures and table still load.
      });
    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  useEffect(() => {
    const controller = new AbortController();

    analyticsApi
      .fetchOwnAnalytics({ page, limit: PAGE_SIZE }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load your analytics.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [page, reloadToken]);

  const totalPages = state.status === 'ready' ? Math.ceil(state.data.total / state.data.limit) : 0;

  const maxViews =
    state.status === 'ready' ? Math.max(0, ...state.data.articles.map((row) => row.views)) : 0;

  // Newest first, so the last 30 days are always inside the overview page
  // unless more than 50 were published in a month.
  const recentCount =
    overview?.rows.filter(
      (row) =>
        row.publishedAt && now.getTime() - new Date(row.publishedAt).getTime() <= 30 * DAY_MS,
    ).length ?? 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title="My analytics"
        description="Readership of your published articles. Only you can see these figures — view counts are never shown publicly."
      />

      {state.status === 'loading' && (
        <div className="space-y-6" aria-busy="true">
          <span className="sr-only" role="status">
            Loading your analytics…
          </span>
          <StatGridSkeleton />
          <TableSkeleton rows={4} columns={5} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load your analytics"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Views"
              value={state.data.totals.totalViews}
              icon="eye"
              hint={
                state.data.totals.publishedArticles > 0
                  ? `≈ ${Math.round(state.data.totals.totalViews / state.data.totals.publishedArticles).toLocaleString()} per article`
                  : 'Deduplicated per reader per day'
              }
            />
            <StatCard
              label="Likes"
              value={state.data.totals.totalLikes}
              icon="heart"
              // Per article, not "% of views": views are de-duplicated per reader
              // per day and likes are not tied to a counted view, so that ratio
              // can exceed 100% and would read as an error.
              hint={
                state.data.totals.publishedArticles > 0
                  ? `≈ ${Math.round(state.data.totals.totalLikes / state.data.totals.publishedArticles).toLocaleString()} per article`
                  : 'Across all your articles'
              }
            />
            <StatCard
              label="Comments · reposts"
              value={state.data.totals.totalComments + state.data.totals.totalReposts}
              icon="comment"
              hint={`${countLabel(state.data.totals.totalComments, 'comment')}, ${countLabel(state.data.totals.totalReposts, 'repost')}`}
            />
            <StatCard
              label="Articles"
              value={state.data.totals.publishedArticles}
              icon="fileText"
              {...(recentCount > 0
                ? { trend: `${String(recentCount)} in the last 30 days` }
                : { hint: 'Published' })}
            />
          </dl>

          {overview && overview.rows.length > 0 && (
            <>
              <Panel
                id="engagement-heading"
                eyebrow="Engagement"
                title="How readers respond"
                description="Likes, comments and reposts on your most recent articles."
              >
                <EngagementChart rows={overview.rows} />
              </Panel>

              <div className="grid gap-6 lg:grid-cols-2">
                <Panel
                  id="top-heading"
                  eyebrow="Top content"
                  title="Most read"
                  description={
                    overview.total > overview.rows.length
                      ? `Ranked by views among your ${String(overview.rows.length)} most recent articles.`
                      : 'Your articles ranked by views.'
                  }
                >
                  <TopContent rows={overview.rows} />
                </Panel>
                <Panel
                  id="activity-heading"
                  eyebrow="Activity"
                  title="Publishing rhythm"
                  description="Articles published each month."
                >
                  <PublishingActivity rows={overview.rows} now={now} />
                </Panel>
              </div>
            </>
          )}

          {state.data.articles.length === 0 ? (
            <EmptyState
              icon="barChart"
              title="No published articles yet"
              description="Analytics start collecting the moment your first article is published. Drafts and articles in review show nothing here."
              action={
                <Link to="/write" className={buttonClass({ variant: 'primary', size: 'sm' })}>
                  Write an article
                </Link>
              }
            />
          ) : (
            <section aria-labelledby="per-article-heading" className="space-y-4">
              <h2 id="per-article-heading" className="font-display text-lg font-semibold text-ink">
                All articles
              </h2>

              <div className="hidden overflow-hidden rounded-xl border border-line bg-surface md:block">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">
                    Your published articles and their readership
                  </caption>
                  <thead className="border-b border-line bg-subtle/50 font-mono text-[0.6875rem] tracking-[0.08em] text-faint uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Article
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Published
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">
                        Views
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">
                        Likes
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">
                        Comments
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right font-medium">
                        Reposts
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {state.data.articles.map((row) => (
                      <tr key={row.id} className="transition-colors hover:bg-subtle/50">
                        <td className="max-w-xs px-4 py-3">
                          <Link
                            to={`/articles/${encodeURIComponent(row.slug)}`}
                            className="block truncate font-medium text-ink transition-colors hover:text-accent"
                          >
                            {row.title}
                          </Link>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-muted">
                          {row.publishedAt ? new Date(row.publishedAt).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <MetricBar value={row.views} max={maxViews} />
                        </td>
                        <td className="px-4 py-3 text-right text-muted tabular-nums">
                          {row.likes}
                        </td>
                        <td className="px-4 py-3 text-right text-muted tabular-nums">
                          {row.comments}
                        </td>
                        <td className="px-4 py-3 text-right text-muted tabular-nums">
                          {row.reposts}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface md:hidden">
                {state.data.articles.map((row) => (
                  <li key={row.id} className="space-y-2.5 p-4">
                    <Link
                      to={`/articles/${encodeURIComponent(row.slug)}`}
                      className="block font-medium text-ink"
                    >
                      {row.title}
                    </Link>
                    <p className="text-xs text-faint">
                      {row.publishedAt
                        ? `Published ${new Date(row.publishedAt).toLocaleDateString()}`
                        : 'Not published'}
                    </p>
                    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                      <div className="flex items-center gap-1">
                        <Icon name="eye" className="h-3.5 w-3.5" />
                        <dt className="sr-only">Views</dt>
                        <dd className="font-medium text-ink tabular-nums">{row.views}</dd>
                      </div>
                      <div className="flex items-center gap-1">
                        <Icon name="heart" className="h-3.5 w-3.5" />
                        <dt className="sr-only">Likes</dt>
                        <dd className="tabular-nums">{row.likes}</dd>
                      </div>
                      <div className="flex items-center gap-1">
                        <Icon name="comment" className="h-3.5 w-3.5" />
                        <dt className="sr-only">Comments</dt>
                        <dd className="tabular-nums">{row.comments}</dd>
                      </div>
                      <div className="flex items-center gap-1">
                        <Icon name="repost" className="h-3.5 w-3.5" />
                        <dt className="sr-only">Reposts</dt>
                        <dd className="tabular-nums">{row.reposts}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>

              <Pagination
                page={page}
                totalPages={totalPages}
                label="Analytics pages"
                onChange={(next) => {
                  setState({ status: 'loading' });
                  setPage(next);
                }}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
