import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as analyticsApi from '../../features/analytics/analytics.api';
import { StatCard } from '../../features/analytics/StatCard';
import type { AuthorAnalyticsResponse } from '../../features/analytics/analytics.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';

/**
 * "My Article Analytics" (docs/PRD.md §28, §32.1, docs/UI-UX.md §9).
 *
 * The author's own published articles only — the server resolves the owner
 * from the session. View counts appear here and nowhere public
 * (docs/PRD.md §4).
 */

const PAGE_SIZE = 10;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; data: AuthorAnalyticsResponse }
  | { status: 'error'; message: string };

export function MyAnalyticsPage() {
  const [page, setPage] = useState(1);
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
  }, [page]);

  const totalPages = state.status === 'ready' ? Math.ceil(state.data.total / state.data.limit) : 0;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">My article analytics</h1>
        <p className="text-sm text-slate-600">
          Readership of your published articles. Only you can see these figures — view counts are
          never shown publicly.
        </p>
      </header>

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading your analytics…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Views" value={state.data.totals.totalViews} />
            <StatCard label="Likes" value={state.data.totals.totalLikes} />
            <StatCard label="Comments" value={state.data.totals.totalComments} />
            <StatCard label="Reposts" value={state.data.totals.totalReposts} />
          </dl>

          {state.data.articles.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
              <p>You have no published articles yet.</p>
              <Link
                to="/write"
                className="mt-2 inline-block text-sm underline hover:text-slate-900"
              >
                Write an article
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Your published articles and their readership</caption>
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Article
                    </th>
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Published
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
                  {state.data.articles.map((row) => (
                    <tr key={row.id} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-2 pr-4">
                        <Link
                          to={`/articles/${encodeURIComponent(row.slug)}`}
                          className="font-medium text-slate-900 hover:underline"
                        >
                          {row.title}
                        </Link>
                      </td>
                      <td className="py-2 pr-4 text-slate-600">
                        {row.publishedAt ? new Date(row.publishedAt).toLocaleDateString() : '—'}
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
