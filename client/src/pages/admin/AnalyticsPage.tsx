import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as analyticsApi from '../../features/analytics/analytics.api';
import { StatCard } from '../../features/analytics/StatCard';
import { MetricBar } from '../../features/analytics/MetricBar';
import { AdminActivityPanels } from '../../features/analytics/AdminActivityPanels';
import type {
  AdminAnalyticsResponse,
  AdminOverview,
} from '../../features/analytics/analytics.types';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import { ApiRequestError } from '../../services/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { StatGridSkeleton, TableSkeleton } from '../../components/ui/Skeleton';
import { Icon } from '../../components/ui/Icon';

/**
 * Platform analytics (docs/PRD.md §28, §32.3, docs/UI-UX.md §9).
 *
 * Analytics only: reports, removal requests, moderation and audit data are
 * deliberately absent — they live under Moderation. The server authorises
 * every request again; this page is a convenience, not a control.
 */

const PAGE_SIZE = 10;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; overview: AdminOverview; articles: AdminAnalyticsResponse }
  | { status: 'forbidden' }
  | { status: 'error'; message: string };

export function AdminAnalyticsPage() {
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      analyticsApi.fetchAdminOverview(controller.signal),
      analyticsApi.fetchAdminArticleAnalytics({ page, limit: PAGE_SIZE }, controller.signal),
    ])
      .then(([overviewResult, articles]) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', overview: overviewResult.overview, articles });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        if (error instanceof ApiRequestError && error.status === 403) {
          setState({ status: 'forbidden' });
          return;
        }

        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load platform analytics.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [page, reloadToken]);

  const totalPages =
    state.status === 'ready' ? Math.ceil(state.articles.total / state.articles.limit) : 0;

  const maxViews =
    state.status === 'ready' ? Math.max(0, ...state.articles.articles.map((row) => row.views)) : 0;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Administration"
        title="Platform analytics"
        description="Platform activity, recent work and readership. View counts are never shown publicly."
      />

      {state.status === 'loading' && (
        <div className="space-y-6" aria-busy="true">
          <span className="sr-only" role="status">
            Loading platform analytics…
          </span>
          <StatGridSkeleton cards={6} />
          <TableSkeleton rows={5} columns={5} />
        </div>
      )}

      {state.status === 'forbidden' && (
        <EmptyState
          icon="shield"
          title="Administrators only"
          description="Platform analytics are limited to administrator accounts. The server refuses this data to anyone else."
        />
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load platform analytics"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Users" value={state.overview.totalUsers} icon="users" />
            <StatCard
              label="Published"
              value={state.overview.totalPublishedArticles}
              icon="fileText"
            />
            <StatCard label="Views" value={state.overview.totalViews} icon="eye" />
            <StatCard label="Likes" value={state.overview.totalLikes} icon="heart" />
            <StatCard label="Comments" value={state.overview.totalComments} icon="comment" />
            <StatCard label="Reposts" value={state.overview.totalReposts} icon="repost" />
          </dl>

          <AdminActivityPanels />

          {state.articles.articles.length === 0 ? (
            <EmptyState
              icon="barChart"
              title="No articles yet"
              description="Once articles exist, this table ranks every one of them by lifetime views — including unpublished ones, which keep the views they earned."
            />
          ) : (
            <section aria-labelledby="ranked-heading" className="space-y-4">
              <h2 id="ranked-heading" className="font-display text-lg font-semibold text-ink">
                Articles by lifetime views
              </h2>

              <div className="hidden overflow-hidden rounded-xl border border-line bg-surface lg:block">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Articles ranked by lifetime views</caption>
                  <thead className="border-b border-line bg-subtle/50 font-mono text-[0.6875rem] tracking-[0.08em] text-faint uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Article
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Author
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        Status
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
                    {state.articles.articles.map((row) => (
                      <tr key={row.id} className="transition-colors hover:bg-subtle/50">
                        <td className="max-w-xs px-4 py-3">
                          {row.status === 'PUBLISHED' ? (
                            <Link
                              to={`/articles/${encodeURIComponent(row.slug)}`}
                              className="block truncate font-medium text-ink transition-colors hover:text-accent"
                            >
                              {row.title}
                            </Link>
                          ) : (
                            <span className="block truncate font-medium text-ink">{row.title}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-muted">
                          {row.author?.fullName ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={statusTone(row.status)}>{statusLabel(row.status)}</Badge>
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

              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface lg:hidden">
                {state.articles.articles.map((row) => (
                  <li key={row.id} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={statusTone(row.status)}>{statusLabel(row.status)}</Badge>
                      <span className="text-xs text-faint">{row.author?.fullName ?? '—'}</span>
                    </div>

                    {row.status === 'PUBLISHED' ? (
                      <Link
                        to={`/articles/${encodeURIComponent(row.slug)}`}
                        className="block font-medium text-ink"
                      >
                        {row.title}
                      </Link>
                    ) : (
                      <p className="font-medium text-ink">{row.title}</p>
                    )}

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
