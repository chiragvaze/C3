import { useEffect, useState } from 'react';
import * as moderationApi from './moderation.api';
import type { AuditLogEntry } from './moderation.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';

/**
 * The read-only admin audit-log viewer (docs/PRD.md §45, docs/SECURITY.md §20).
 *
 * There is no action here beyond paging — the viewer has no write path.
 */

const PAGE_SIZE = 20;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; logs: AuditLogEntry[]; total: number }
  | { status: 'error'; message: string };

export function AuditLogTab() {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    moderationApi
      .fetchAuditLogs({ page, limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', logs: result.logs, total: result.total });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load the audit log.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [page]);

  const totalPages = state.status === 'ready' ? Math.ceil(state.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-6">
      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading the audit log…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.logs.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
          No administrative actions recorded yet.
        </div>
      )}

      {state.status === 'ready' && state.logs.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Administrative and reviewer action history</caption>
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="py-2 pr-4 font-medium">
                  When
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Actor
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Action
                </th>
                <th scope="col" className="py-2 font-medium">
                  Target
                </th>
              </tr>
            </thead>
            <tbody>
              {state.logs.map((entry) => (
                <tr key={entry.id} className="border-b border-slate-100 last:border-b-0 align-top">
                  <td className="py-2 pr-4 whitespace-nowrap text-slate-600">
                    {new Date(entry.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 pr-4 text-slate-900">
                    {entry.actor ? `@${entry.actor.username}` : 'Former member'}
                  </td>
                  <td className="py-2 pr-4 font-mono text-xs text-slate-700">{entry.action}</td>
                  <td className="py-2 text-xs text-slate-600">
                    {entry.targetType} · {entry.targetId}
                  </td>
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
    </div>
  );
}
