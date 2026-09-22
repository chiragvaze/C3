import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as moderationApi from './moderation.api';
import type { RemovalRequest } from './moderation.types';
import { ApiRequestError } from '../../services/apiClient';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/toast/useToast';

/**
 * The admin removal-requests queue (docs/API.md §12, docs/PRD.md §27).
 *
 * Approving unpublishes the article (docs/PRD.md §27: "Admin decides whether
 * to remove/unpublish the article"); rejecting leaves it published. Approval
 * takes work off every public surface, so it confirms and says exactly that
 * before it happens.
 */

type StatusFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

const STATUS_TABS = [
  { value: 'PENDING' as const, label: 'Pending' },
  { value: 'APPROVED' as const, label: 'Approved' },
  { value: 'REJECTED' as const, label: 'Rejected' },
  { value: 'ALL' as const, label: 'All' },
];

const STATUS_TONE: Record<string, BadgeTone> = {
  PENDING: 'warning',
  APPROVED: 'positive',
  REJECTED: 'neutral',
};

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; requests: RemovalRequest[] }
  | { status: 'error'; message: string };

interface PendingDecision {
  request: RemovalRequest;
  decision: 'APPROVED' | 'REJECTED';
}

export function RemovalRequestsTab() {
  const toast = useToast();
  const [filter, setFilter] = useState<StatusFilter>('PENDING');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PendingDecision | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    moderationApi
      .fetchAdminRemovalRequests(
        { ...(filter === 'ALL' ? {} : { status: filter }), limit: 50 },
        controller.signal,
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', requests: result.requests });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load removal requests.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [filter, reloadToken]);

  const resolve = useCallback(async () => {
    if (!confirming) return;

    const { request, decision } = confirming;
    setBusyId(request.id);
    setConfirmError(null);

    try {
      await moderationApi.resolveRemovalRequest(request.id, decision);
      setConfirming(null);
      toast.show(
        decision === 'APPROVED'
          ? 'Approved — the article is unpublished.'
          : 'Rejected — the article stays published.',
      );
      setReloadToken((token) => token + 1);
    } catch (error) {
      setConfirmError(
        error instanceof ApiRequestError ? error.message : 'That decision could not be recorded.',
      );
    } finally {
      setBusyId(null);
    }
  }, [confirming, toast]);

  return (
    <div className="space-y-5">
      <Tabs
        label="Removal request status"
        items={STATUS_TABS}
        value={filter}
        onChange={setFilter}
      />

      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading removal requests…
          </span>
          <ListSkeleton rows={2} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load removal requests"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.requests.length === 0 && (
        <EmptyState
          icon={filter === 'PENDING' ? 'check' : 'archive'}
          title={filter === 'PENDING' ? 'No pending requests' : 'Nothing here'}
          description={
            filter === 'PENDING'
              ? 'When an author asks for a published article to be taken down, the request waits here for a decision.'
              : 'No removal requests match this filter yet.'
          }
        />
      )}

      {state.status === 'ready' && state.requests.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {state.requests.map((item) => (
            <li key={item.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  {item.article ? (
                    <Link
                      to={`/articles/${encodeURIComponent(item.article.slug)}`}
                      className="block truncate font-medium text-ink transition-colors hover:text-accent"
                    >
                      {item.article.title}
                    </Link>
                  ) : (
                    <p className="text-sm text-faint italic">This article no longer exists.</p>
                  )}

                  <blockquote className="border-l-2 border-line pl-3 text-sm text-muted">
                    {item.reason}
                  </blockquote>

                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-faint">
                    <span>
                      Requested by{' '}
                      {item.requester ? (
                        <Link
                          to={`/u/${encodeURIComponent(item.requester.username)}`}
                          className="text-muted hover:text-ink"
                        >
                          @{item.requester.username}
                        </Link>
                      ) : (
                        'a former member'
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </time>
                  </p>

                  {item.adminComment && (
                    <p className="text-xs text-muted">Admin note: {item.adminComment}</p>
                  )}
                </div>

                <Badge tone={STATUS_TONE[item.status] ?? 'neutral'}>
                  {item.status.toLowerCase()}
                </Badge>
              </div>

              {item.status === 'PENDING' && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    icon="eyeOff"
                    onClick={() => {
                      setConfirmError(null);
                      setConfirming({ request: item, decision: 'APPROVED' });
                    }}
                  >
                    Approve &amp; unpublish
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="close"
                    onClick={() => {
                      setConfirmError(null);
                      setConfirming({ request: item, decision: 'REJECTED' });
                    }}
                  >
                    Reject
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {confirming && (
        <ConfirmDialog
          title={
            confirming.decision === 'APPROVED'
              ? 'Approve removal and unpublish?'
              : 'Reject this request?'
          }
          {...(confirming.request.article ? { description: confirming.request.article.title } : {})}
          detail={
            confirming.decision === 'APPROVED' ? (
              <p>
                The article is unpublished immediately: it leaves Explore, Trending, Featured and
                every feed. Its record, slug and publication date are kept in the archive, and
                republishing is not part of the workflow.
              </p>
            ) : (
              <p>
                The article stays published and the author is free to file another request later.
              </p>
            )
          }
          confirmLabel={confirming.decision === 'APPROVED' ? 'Unpublish article' : 'Reject request'}
          tone={confirming.decision === 'APPROVED' ? 'danger' : 'default'}
          pending={busyId === confirming.request.id}
          error={confirmError}
          onConfirm={() => void resolve()}
          onCancel={() => {
            setConfirming(null);
            setConfirmError(null);
          }}
        />
      )}
    </div>
  );
}
