import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as moderationApi from './moderation.api';
import type { RemovalRequest } from './moderation.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';

/**
 * The admin removal-requests queue (docs/API.md §12, docs/PRD.md §27).
 *
 * Approving unpublishes the article (docs/PRD.md §27: "Admin decides whether
 * to remove/unpublish the article"); rejecting leaves it published.
 */

type StatusFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

const STATUS_TABS: ReadonlyArray<{ label: string; value: StatusFilter }> = [
  { label: 'Pending', value: 'PENDING' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Rejected', value: 'REJECTED' },
  { label: 'All', value: 'ALL' },
];

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; requests: RemovalRequest[] }
  | { status: 'error'; message: string };

export function RemovalRequestsTab() {
  const [filter, setFilter] = useState<StatusFilter>('PENDING');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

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

  const resolve = useCallback(
    async (item: RemovalRequest, status: 'APPROVED' | 'REJECTED', label: string) => {
      setBusyId(item.id);
      setNotice(null);
      setActionError(null);

      try {
        await moderationApi.resolveRemovalRequest(item.id, status);
        setNotice(label);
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

  return (
    <div className="space-y-6">
      <nav aria-label="Removal request status" className="flex flex-wrap gap-2">
        {STATUS_TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => {
              setFilter(option.value);
              setNotice(null);
              setActionError(null);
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
          Loading removal requests…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.requests.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
          Nothing here.
        </div>
      )}

      {state.status === 'ready' && state.requests.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {state.requests.map((item) => {
            const busy = busyId === item.id;

            return (
              <li key={item.id} className="space-y-3 px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    {item.article ? (
                      <Link
                        to={`/articles/${encodeURIComponent(item.article.slug)}`}
                        className="truncate font-medium text-slate-900 hover:underline"
                      >
                        {item.article.title}
                      </Link>
                    ) : (
                      <p className="text-sm italic text-slate-500">
                        This article no longer exists.
                      </p>
                    )}
                    <p className="text-sm text-slate-700">{item.reason}</p>
                    <p className="text-xs text-slate-500">
                      Requested by{' '}
                      {item.requester ? `@${item.requester.username}` : 'a former member'}
                    </p>
                  </div>

                  <StatusPill
                    tone={
                      item.status === 'PENDING'
                        ? 'neutral'
                        : item.status === 'APPROVED'
                          ? 'positive'
                          : 'negative'
                    }
                  >
                    {item.status}
                  </StatusPill>
                </div>

                {item.status === 'PENDING' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void resolve(item, 'APPROVED', 'Approved — the article is unpublished.')
                      }
                      className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      {busy ? 'Working…' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void resolve(item, 'REJECTED', 'Rejected — the article stays published.')
                      }
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
