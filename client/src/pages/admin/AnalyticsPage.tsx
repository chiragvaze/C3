import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as analyticsApi from '../../features/analytics/analytics.api';
import { StatCard } from '../../features/analytics/StatCard';
import type {
  AdminAnalyticsResponse,
  AdminOverview,
} from '../../features/analytics/analytics.types';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';

/**
 * Platform analytics (docs/PRD.md §28, §32.3, docs/UI-UX.md §9).
 *
 * Analytics only: reports, removal requests, moderation and audit data are
 * deliberately absent — they belong to the admin/moderation phase. The server
 * authorises every request again; this page is a convenience, not a control.
 */

const PAGE_SIZE = 10;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; overview: AdminOverview; articles: AdminAnalyticsResponse }
  | { status: 'forbidden' }
  | { status: 'error'; message: string };

export function AdminAnalyticsPage() {
  const [page, setPage] = useState(1);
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
  }, [page]);

  const totalPages =
    state.status === 'ready' ? Math.ceil(state.articles.total / state.articles.limit) : 0;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Platform analytics</h1>
        <p className="text-sm text-slate-600">
          Readership and engagement across the platform. View counts are never shown publicly.
        </p>
      </header>

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading platform analytics…
        </p>
      )}

      {state.status === 'forbidden' && (
        <Alert tone="error">Platform analytics are available to administrators only.</Alert>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && (
        <>
          <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Users" value={state.overview.totalUsers} />
            <StatCard label="Published" value={state.overview.totalPublishedArticles} />
            <StatCard label="Views" value={state.overview.totalViews} />
            <StatCard label="Likes" value={state.overview.totalLikes} />
            <StatCard label="Comments" value={state.overview.totalComments} />
            <StatCard label="Reposts" value={state.overview.totalReposts} />
          </dl>

          {state.articles.articles.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
              No articles exist yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Articles ranked by lifetime views</caption>
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Article
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Author
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-medium">
                      Views
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-medium">
                      Likes
                    </th>
                    <th scope="col" className="py-2 pr-4 text-right font-medium">
                      Comments
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Reposts
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {state.articles.articles.map((row) => (
                    <tr key={row.id} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-2 pr-4">
                        {row.status === 'PUBLISHED' ? (
                          <Link
                            to={`/articles/${encodeURIComponent(row.slug)}`}
                            className="font-medium text-slate-900 hover:underline"
                          >
                            {row.title}
                          </Link>
                        ) : (
                          <span className="font-medium text-slate-900">{row.title}</span>
                        )}
                      </td>
                      <td className="py-2 pr-4 text-slate-600">{row.author?.fullName ?? '—'}</td>
                      <td className="py-2 pr-4">
                        <StatusPill tone={statusTone(row.status)}>
                          {statusLabel(row.status)}
                        </StatusPill>
                      </td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.views}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.likes}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{row.comments}</td>
                      <td className="py-2 text-right tabular-nums">{row.reposts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <nav aria-label="Pagination" className="flex items-center justify-between text-sm">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => {
                  setState({ status: 'loading' });
                  setPage((current) => current - 1);
                }}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-slate-600">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setState({ status: 'loading' });
                  setPage((current) => current + 1);
                }}
                className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
