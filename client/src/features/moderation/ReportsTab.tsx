import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as moderationApi from './moderation.api';
import type { AdminReport, ReportAction } from './moderation.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';

/**
 * The admin report queue and resolution (docs/API.md §11, docs/PRD.md §25, §26).
 *
 * `DELETE_CONTENT` and `WARN` are only offered for a `COMMENT` report — the
 * server refuses both for an `ARTICLE` report (docs/PRD.md §25 ties them to
 * comment moderation), which is handled instead through Publishing (unpublish)
 * or a removal request.
 */

type StatusFilter = 'OPEN' | 'DISMISSED' | 'ACTION_TAKEN' | 'ALL';

const STATUS_TABS: ReadonlyArray<{ label: string; value: StatusFilter }> = [
  { label: 'Open', value: 'OPEN' },
  { label: 'Dismissed', value: 'DISMISSED' },
  { label: 'Action taken', value: 'ACTION_TAKEN' },
  { label: 'All', value: 'ALL' },
];

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; reports: AdminReport[] }
  | { status: 'error'; message: string };

export function ReportsTab() {
  const [filter, setFilter] = useState<StatusFilter>('OPEN');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    moderationApi
      .fetchAdminReports(
        { ...(filter === 'ALL' ? {} : { status: filter }), limit: 50 },
        controller.signal,
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', reports: result.reports });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not load reports.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [filter, reloadToken]);

  const resolve = useCallback(async (report: AdminReport, action: ReportAction, label: string) => {
    setBusyId(report.id);
    setNotice(null);
    setActionError(null);

    try {
      await moderationApi.resolveReport(report.id, action);
      setNotice(label);
      setReloadToken((token) => token + 1);
    } catch (error) {
      setActionError(
        error instanceof ApiRequestError ? error.message : 'That action could not be completed.',
      );
    } finally {
      setBusyId(null);
    }
  }, []);

  return (
    <div className="space-y-6">
      <nav aria-label="Report status" className="flex flex-wrap gap-2">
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
          Loading reports…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.reports.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
          Nothing here.
        </div>
      )}

      {state.status === 'ready' && state.reports.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {state.reports.map((report) => {
            const busy = busyId === report.id;
            const isOpen = report.status === 'OPEN';
            const isComment = report.targetType === 'COMMENT';

            return (
              <li key={report.id} className="space-y-3 px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs uppercase tracking-wide text-slate-500">
                      {report.targetType} · {report.reason}
                    </p>
                    <TargetSummary report={report} />
                    <p className="text-xs text-slate-500">
                      Reported by{' '}
                      {report.reporter ? `@${report.reporter.username}` : 'a former member'}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <StatusPill
                      tone={
                        isOpen
                          ? 'neutral'
                          : report.adminAction === 'DISMISS'
                            ? 'neutral'
                            : 'positive'
                      }
                    >
                      {report.status}
                    </StatusPill>
                  </div>
                </div>

                {isOpen && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void resolve(report, 'DISMISS', 'Report dismissed.')}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busy ? 'Working…' : 'Dismiss'}
                    </button>

                    {isComment && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resolve(report, 'DELETE_CONTENT', 'Comment removed.')}
                          className="rounded-md border border-rose-300 px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                        >
                          Delete comment
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void resolve(report, 'WARN', 'Warning recorded.')}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          Warn author
                        </button>
                      </>
                    )}

                    {!isComment && report.target?.type === 'ARTICLE' && (
                      <Link
                        to="/admin/publishing"
                        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Go to Publishing to unpublish
                      </Link>
                    )}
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

function TargetSummary({ report }: { report: AdminReport }) {
  if (!report.target) {
    return <p className="text-sm text-slate-500 italic">This content no longer exists.</p>;
  }

  if (report.target.type === 'ARTICLE') {
    return (
      <Link
        to={`/articles/${encodeURIComponent(report.target.slug)}`}
        className="truncate font-medium text-slate-900 hover:underline"
      >
        {report.target.title}
      </Link>
    );
  }

  return (
    <p
      className={`truncate text-sm ${report.target.deleted ? 'italic text-slate-500' : 'text-slate-900'}`}
    >
      {report.target.deleted ? 'Comment already removed' : report.target.content}
    </p>
  );
}
