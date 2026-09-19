import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import type { ArticleSummary } from '../../features/articles/article.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: ArticleSummary[] }
  | { status: 'error'; message: string };

/**
 * Author dashboard — "My Articles" (docs/UI-UX.md §9).
 *
 * Only drafts can exist in this phase; the remaining documented sections
 * (Under Review, Approved, Published, ...) arrive with the phases that create
 * those states.
 */
export function MyArticlesPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    articleApi
      .fetchMyArticles(undefined, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load your articles.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  const handleDelete = useCallback(async (article: ArticleSummary) => {
    const confirmed = window.confirm(`Delete "${article.title}"? This cannot be undone.`);
    if (!confirmed) return;

    setDeletingId(article.id);
    try {
      await articleApi.deleteArticle(article.id);
      setReloadToken((token) => token + 1);
    } catch {
      setState({ status: 'error', message: 'Could not delete that draft.' });
    } finally {
      setDeletingId(null);
    }
  }, []);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">My articles</h1>
          <p className="text-sm text-slate-600">Drafts you are working on.</p>
        </div>

        <Link
          to="/write"
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Write an article
        </Link>
      </header>

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading your articles…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.articles.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center">
          <p className="text-slate-600">You have not started an article yet.</p>
          <Link to="/write" className="mt-2 inline-block text-sm underline hover:text-slate-900">
            Write your first article
          </Link>
        </div>
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {state.articles.map((article) => (
            <li key={article.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{article.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {article.category?.name ?? 'No category'} · Updated{' '}
                  {new Date(article.updatedAt).toLocaleDateString()}
                </p>
              </div>

              <StatusPill tone={article.status === 'DRAFT' ? 'neutral' : 'positive'}>
                {article.status}
              </StatusPill>

              <div className="flex items-center gap-2">
                <Link
                  to={`/write/${article.id}`}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={() => void handleDelete(article)}
                  disabled={deletingId === article.id}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                >
                  {deletingId === article.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
