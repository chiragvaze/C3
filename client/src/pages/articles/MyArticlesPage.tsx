import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as articleApi from '../../features/articles/article.api';
import * as moderationApi from '../../features/moderation/moderation.api';
import { RemovalRequestDialog } from '../../features/moderation/RemovalRequestDialog';
import type { ArticleStatus, ArticleSummary } from '../../features/articles/article.types';
import {
  STATUS_FILTERS,
  canDelete,
  canSubmit,
  canWithdraw,
  openArticleLabel,
  publicationSummary,
  statusLabel,
  statusTone,
} from '../../features/articles/articleStatus';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: ArticleSummary[] }
  | { status: 'error'; message: string };

type Filter = ArticleStatus | 'ALL';

/**
 * Author dashboard — "My Articles" (docs/UI-UX.md §9).
 *
 * The filter tabs mirror the documented dashboard sections. Which actions
 * appear depends on the article's workflow state; the server re-checks every
 * one of them.
 */
export function MyArticlesPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [filter, setFilter] = useState<Filter>('ALL');
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [requestingRemovalFor, setRequestingRemovalFor] = useState<ArticleSummary | null>(null);
  const [removalError, setRemovalError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    articleApi
      .fetchMyArticles(filter === 'ALL' ? undefined : filter, controller.signal)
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
  }, [reloadToken, filter]);

  const runAction = useCallback(
    async (article: ArticleSummary, action: () => Promise<unknown>, message: string) => {
      setBusyId(article.id);
      setNotice(null);
      setActionError(null);

      try {
        await action();
        setNotice(message);
        setReloadToken((token) => token + 1);
      } catch (error) {
        setActionError(
          error instanceof ApiRequestError ? error.message : 'That action could not be completed.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [],
  );

  const handleDelete = useCallback(
    async (article: ArticleSummary) => {
      const confirmed = window.confirm(`Delete "${article.title}"? This cannot be undone.`);
      if (!confirmed) return;
      await runAction(article, () => articleApi.deleteArticle(article.id), 'Draft deleted.');
    },
    [runAction],
  );

  const handleRequestRemoval = useCallback(
    async (reason: string) => {
      const article = requestingRemovalFor;
      if (!article) return;

      setBusyId(article.id);
      setRemovalError(null);

      try {
        await moderationApi.createRemovalRequest(article.id, reason);
        setRequestingRemovalFor(null);
        setNotice(`Removal requested for “${article.title}”. An administrator will review it.`);
      } catch (error) {
        setRemovalError(
          error instanceof ApiRequestError ? error.message : 'Could not submit that request.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [requestingRemovalFor],
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">My articles</h1>
          <p className="text-sm text-slate-600">Everything you have written, by status.</p>
        </div>

        <Link
          to="/write"
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Write an article
        </Link>
      </header>

      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => {
              setFilter(option.value);
            }}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
              filter === option.value
                ? 'bg-slate-900 text-white ring-slate-900'
                : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'
            }`}
          >
            {option.label}
          </button>
        ))}
      </nav>

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading your articles…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.articles.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center">
          <p className="text-slate-600">
            {filter === 'ALL'
              ? 'You have not started an article yet.'
              : 'Nothing with that status yet.'}
          </p>
          {filter === 'ALL' && (
            <Link to="/write" className="mt-2 inline-block text-sm underline hover:text-slate-900">
              Write your first article
            </Link>
          )}
        </div>
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {state.articles.map((article) => {
            const busy = busyId === article.id;

            return (
              <li key={article.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{article.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {article.category?.name ?? 'No category'} · Updated{' '}
                    {new Date(article.updatedAt).toLocaleDateString()}
                  </p>
                  {/* Publication state is shown but never actionable here:
                      publishing is an administrator's decision
                      (docs/PRD.md §22). */}
                  {publicationSummary(article) && (
                    <p className="mt-0.5 text-xs text-slate-600">{publicationSummary(article)}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <StatusPill tone={statusTone(article.status)}>
                    {statusLabel(article.status)}
                  </StatusPill>
                  {article.featured.isFeatured && <StatusPill tone="positive">Featured</StatusPill>}
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    to={`/write/${article.id}`}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {openArticleLabel(article.status)}
                  </Link>

                  {canSubmit(article.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          article,
                          () => articleApi.submitArticle(article.id),
                          'Submitted for review.',
                        )
                      }
                      className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {busy ? 'Submitting…' : 'Submit'}
                    </button>
                  )}

                  {canWithdraw(article.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          article,
                          () => articleApi.withdrawArticle(article.id),
                          'Withdrawn. This article is a draft again.',
                        )
                      }
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busy ? 'Withdrawing…' : 'Withdraw'}
                    </button>
                  )}

                  {canDelete(article.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(article)}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    >
                      {busy ? 'Deleting…' : 'Delete'}
                    </button>
                  )}

                  {/* A published article cannot be deleted directly — the
                      author instead requests removal (docs/PRD.md §27). */}
                  {article.status === 'PUBLISHED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRemovalError(null);
                        setRequestingRemovalFor(article);
                      }}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    >
                      Request removal
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {requestingRemovalFor && (
        <RemovalRequestDialog
          title={requestingRemovalFor.title}
          submitting={busyId === requestingRemovalFor.id}
          error={removalError}
          onSubmit={(reason) => void handleRequestRemoval(reason)}
          onCancel={() => {
            setRequestingRemovalFor(null);
            setRemovalError(null);
          }}
        />
      )}
    </div>
  );
}
