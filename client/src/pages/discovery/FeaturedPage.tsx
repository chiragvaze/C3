import { useEffect, useState } from 'react';
import * as discoveryApi from '../../features/discovery/discovery.api';
import { ArticleCard } from '../../features/articles/ArticleCard';
import type { PublicArticleSummary } from '../../features/articles/article.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';

/** Public Featured browsing (docs/PRD.md §21, docs/UI-UX.md §2). */

const PAGE_SIZE = 10;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: PublicArticleSummary[]; total: number }
  | { status: 'error'; message: string };

export function FeaturedPage() {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    discoveryApi
      .fetchFeatured({ page, limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles, total: result.total });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not load Featured.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [page]);

  const totalPages = state.status === 'ready' ? Math.ceil(state.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Featured</h1>
        <p className="text-sm text-slate-600">
          Articles nominated by reviewers and approved by the editorial team.
        </p>
      </header>

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.articles.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
          Nothing is featured yet.
        </div>
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <>
          <div>
            {state.articles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>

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
