import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as analyticsApi from '../../features/analytics/analytics.api';
import { StatCard } from '../../features/analytics/StatCard';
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
 * The per-article breakdown is a table on a wide screen and a stack of cards
 * on a narrow one: six numeric columns cannot be read on a phone.
 */

const PAGE_SIZE = 10;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: AuthorAnalyticsResponse }
  | { status: 'error'; message: string };

export function MyAnalyticsPage() {
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [state, setState] = useState<LoadState>({ status: 'loading' });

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
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Views"
              value={state.data.totals.totalViews}
              icon="eye"
              hint="Deduplicated per reader per day"
            />
            <StatCard label="Likes" value={state.data.totals.totalLikes} icon="heart" />
            <StatCard label="Comments" value={state.data.totals.totalComments} icon="comment" />
            <StatCard label="Reposts" value={state.data.totals.totalReposts} icon="repost" />
          </dl>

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
                Per article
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
