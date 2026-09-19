import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as publishingApi from '../publishing/publishing.api';
import type { AdminArticle } from '../publishing/publishing.types';
import { statusLabel, statusTone } from '../articles/articleStatus';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';
import { useAuth } from '../auth/useAuth';

/**
 * Featured Nominations (docs/UI-UX.md §9, docs/PRD.md §21).
 *
 * Articles a reviewer has put forward and an administrator has not yet judged.
 * A reviewer sees the queue read-only: nominating is their half of the
 * workflow, and the decision itself is the administrator's.
 */

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: AdminArticle[] }
  | { status: 'error'; message: string };

export function FeaturedNominations() {
  const { user } = useAuth();
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    publishingApi
      .fetchNominations(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load the nominations.',
        });
      });

    return () => {
      controller.abort();
    };
  }, []);

  if (state.status === 'loading') {
    return (
      <p className="text-sm text-slate-500" role="status">
        Loading nominations…
      </p>
    );
  }

  if (state.status === 'error') {
    return <Alert tone="error">{state.message}</Alert>;
  }

  if (state.articles.length === 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Nominate an approved article from its review page. An administrator makes the final
          decision.
        </p>
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
          No articles are currently nominated for Featured.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {user?.role === 'ADMIN'
          ? 'Approve or decline these nominations from the Publishing dashboard.'
          : 'These nominations are waiting for an administrator’s decision.'}
      </p>

      <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
        {state.articles.map((article) => (
          <li key={article.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-slate-900">{article.title}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {article.author
                  ? `${article.author.fullName} (@${article.author.username})`
                  : 'Unknown author'}
                {' · '}
                {article.category?.name ?? 'No category'}
                {article.featured.nominatedAt && (
                  <>
                    {' · '}
                    Nominated {new Date(article.featured.nominatedAt).toLocaleDateString()}
                  </>
                )}
              </p>
            </div>

            <StatusPill tone={statusTone(article.status)}>{statusLabel(article.status)}</StatusPill>

            {article.status === 'PUBLISHED' && (
              <Link
                to={`/articles/${encodeURIComponent(article.slug)}`}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                View
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
