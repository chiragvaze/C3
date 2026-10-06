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
import { PageHeader } from '../../components/ui/PageHeader';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/toast/useToast';

/**
 * Author dashboard — "My Articles" (docs/UI-UX.md §9).
 *
 * The filter tabs mirror the documented dashboard sections. Which actions
 * appear depends on the article's workflow state; the server re-checks every
 * one of them. Deleting a draft and requesting removal both confirm first —
 * one destroys work, the other reaches a human.
 */

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: ArticleSummary[] }
  | { status: 'error'; message: string };

type Filter = ArticleStatus | 'ALL';

export function MyArticlesPage() {
  const toast = useToast();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [filter, setFilter] = useState<Filter>('ALL');
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [requestingRemovalFor, setRequestingRemovalFor] = useState<ArticleSummary | null>(null);
  const [removalError, setRemovalError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ArticleSummary | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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
      setActionError(null);

      try {
        await action();
        toast.show(message);
        setReloadToken((token) => token + 1);
      } catch (error) {
        setActionError(
          error instanceof ApiRequestError ? error.message : 'That action could not be completed.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [toast],
  );

  const handleDelete = useCallback(async () => {
    const article = deleting;
    if (!article) return;

    setBusyId(article.id);
    setDeleteError(null);

    try {
      await articleApi.deleteArticle(article.id);
      setDeleting(null);
      toast.show('Draft deleted.');
      setReloadToken((token) => token + 1);
    } catch (error) {
      setDeleteError(
        error instanceof ApiRequestError ? error.message : 'Could not delete that draft.',
      );
    } finally {
      setBusyId(null);
    }
  }, [deleting, toast]);

  const handleRequestRemoval = useCallback(
    async (reason: string) => {
      const article = requestingRemovalFor;
      if (!article) return;

      setBusyId(article.id);
      setRemovalError(null);

      try {
        await moderationApi.createRemovalRequest(article.id, reason);
        setRequestingRemovalFor(null);
        toast.show('Removal requested', {
          description: 'An administrator will review your request.',
        });
      } catch (error) {
        setRemovalError(
          error instanceof ApiRequestError ? error.message : 'Could not submit that request.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [requestingRemovalFor, toast],
  );

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Your space"
        title="My articles"
        description="Everything you have written, by status."
        actions={
          <Link to="/write" className={buttonClass({ variant: 'primary', size: 'md' })}>
            <Icon name="pen" className="h-4 w-4" />
            Write an article
          </Link>
        }
      />

      <Tabs
        label="Filter by status"
        items={STATUS_FILTERS.map((option) => ({ value: option.value, label: option.label }))}
        value={filter}
        onChange={(value) => {
          setFilter(value);
          setState({ status: 'loading' });
        }}
      />

      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading your articles…
          </span>
          <ListSkeleton rows={3} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load your articles"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.articles.length === 0 && (
        <EmptyState
          icon="fileText"
          title={
            filter === 'ALL' ? 'You have not written anything yet' : 'Nothing with that status'
          }
          description={
            filter === 'ALL'
              ? 'Start a draft, submit it for review, and the committee will take it from there.'
              : 'Try another status filter — your other articles are still there.'
          }
          action={
            filter === 'ALL' ? (
              <Link to="/write" className={buttonClass({ variant: 'primary', size: 'sm' })}>
                Write your first article
              </Link>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFilter('ALL');
                  setState({ status: 'loading' });
                }}
              >
                Show all articles
              </Button>
            )
          }
        />
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <ul className="animate-fade-in divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          {state.articles.map((article) => {
            const busy = busyId === article.id;
            const summary = publicationSummary(article);

            return (
              <li
                key={article.id}
                className="flex flex-col gap-3 p-4 transition-colors duration-150 hover:bg-subtle/40 sm:flex-row sm:items-center sm:gap-4 sm:px-5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold tracking-tight text-ink">
                      {article.title}
                    </p>
                    <Badge tone={statusTone(article.status)} dot>
                      {statusLabel(article.status)}
                    </Badge>
                    {article.featured.isFeatured && (
                      <Badge tone="highlight" icon="star">
                        Featured
                      </Badge>
                    )}
                  </div>

                  <p className="text-xs text-muted">
                    {article.category?.name ?? 'No category'} · Updated{' '}
                    {new Date(article.updatedAt).toLocaleDateString()}
                    {/* Publication state is shown but never actionable here:
                        publishing is an administrator's decision
                        (docs/PRD.md §22). */}
                    {summary && ` · ${summary}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/write/${article.id}`}
                    className={buttonClass({ variant: 'secondary', size: 'sm' })}
                  >
                    {openArticleLabel(article.status)}
                  </Link>

                  {/* The link above opens the editor; this one opens the
                      published page a reader sees. */}
                  {article.status === 'PUBLISHED' && (
                    <Link
                      to={`/articles/${encodeURIComponent(article.slug)}`}
                      className={buttonClass({ variant: 'ghost', size: 'sm' })}
                    >
                      Read
                    </Link>
                  )}

                  {canSubmit(article.status) && (
                    <Button
                      variant="primary"
                      size="sm"
                      pending={busy}
                      onClick={() =>
                        void runAction(
                          article,
                          () => articleApi.submitArticle(article.id),
                          'Submitted for review.',
                        )
                      }
                    >
                      Submit
                    </Button>
                  )}

                  {canWithdraw(article.status) && (
                    <Button
                      variant="secondary"
                      size="sm"
                      pending={busy}
                      onClick={() =>
                        void runAction(
                          article,
                          () => articleApi.withdrawArticle(article.id),
                          'Withdrawn — this article is a draft again.',
                        )
                      }
                    >
                      Withdraw
                    </Button>
                  )}

                  {canDelete(article.status) && (
                    <Button
                      variant="danger"
                      size="sm"
                      icon="trash"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleting(article);
                      }}
                      aria-label={`Delete draft “${article.title}”`}
                    />
                  )}

                  {/* A published article cannot be deleted directly — the
                      author instead requests removal (docs/PRD.md §27). */}
                  {article.status === 'PUBLISHED' && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setRemovalError(null);
                        setRequestingRemovalFor(article);
                      }}
                    >
                      Request removal
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this draft?"
          description={deleting.title}
          detail={<p>The draft and its content are removed permanently. This cannot be undone.</p>}
          confirmLabel="Delete draft"
          tone="danger"
          pending={busyId === deleting.id}
          error={deleteError}
          onConfirm={() => void handleDelete()}
          onCancel={() => {
            setDeleting(null);
          }}
        />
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
