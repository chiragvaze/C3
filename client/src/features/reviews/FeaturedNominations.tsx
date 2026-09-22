import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as publishingApi from '../publishing/publishing.api';
import type { AdminArticle } from '../publishing/publishing.types';
import { statusLabel, statusTone } from '../articles/articleStatus';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { buttonClass } from '../../components/ui/buttonStyles';
import { Badge } from '../../components/ui/Badge';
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
      <div aria-busy="true">
        <span className="sr-only" role="status">
          Loading nominations…
        </span>
        <ListSkeleton rows={2} />
      </div>
    );
  }

  if (state.status === 'error') {
    return <Alert tone="error">{state.message}</Alert>;
  }

  if (state.articles.length === 0) {
    return (
      <EmptyState
        icon="star"
        title="No pending nominations"
        description="Nominate an approved article from its review page. An administrator makes the final decision."
      />
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        {user?.role === 'ADMIN'
          ? 'Approve or decline these nominations from the Publishing dashboard.'
          : 'These nominations are waiting for an administrator’s decision.'}
      </p>

      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {state.articles.map((article) => (
          <li
            key={article.id}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-ink">{article.title}</p>
              <p className="mt-0.5 text-xs text-muted">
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

            <Badge tone={statusTone(article.status)}>{statusLabel(article.status)}</Badge>

            {article.status === 'PUBLISHED' && (
              <Link
                to={`/articles/${encodeURIComponent(article.slug)}`}
                className={buttonClass({ variant: 'secondary', size: 'sm' })}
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
