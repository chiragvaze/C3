import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as moderationApi from './moderation.api';
import type { AdminReport, ReportAction } from './moderation.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Icon } from '../../components/ui/Icon';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/toast/useToast';

/**
 * The admin report queue and resolution (docs/API.md §11, docs/PRD.md §25, §26).
 *
 * `DELETE_CONTENT` and `WARN` are only offered for a `COMMENT` report — the
 * server refuses both for an `ARTICLE` report (docs/PRD.md §25 ties them to
 * comment moderation), which is handled instead through Publishing (unpublish)
 * or a removal request.
 *
 * Deleting a reported comment is irreversible for its author, so it confirms
 * first and the confirming button carries the danger treatment. Dismissing
 * does not: it changes nothing a reader can see.
 */

type StatusFilter = 'OPEN' | 'DISMISSED' | 'ACTION_TAKEN' | 'ALL';

const STATUS_TABS = [
  { value: 'OPEN' as const, label: 'Open' },
  { value: 'DISMISSED' as const, label: 'Dismissed' },
  { value: 'ACTION_TAKEN' as const, label: 'Action taken' },
  { value: 'ALL' as const, label: 'All' },
];

const STATUS_TONE: Record<string, BadgeTone> = {
  OPEN: 'warning',
  DISMISSED: 'neutral',
  ACTION_TAKEN: 'positive',
};

const REASON_LABELS: Record<string, string> = {
  SPAM: 'Spam',
  INAPPROPRIATE: 'Inappropriate',
  COPYRIGHT: 'Copyright',
  FALSE_INFORMATION: 'False information',
  OTHER: 'Other',
};

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; reports: AdminReport[] }
  | { status: 'error'; message: string };

interface PendingAction {
  report: AdminReport;
  action: ReportAction;
}

export function ReportsTab() {
  const toast = useToast();
  const [filter, setFilter] = useState<StatusFilter>('OPEN');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PendingAction | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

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

  const resolve = useCallback(
    async (report: AdminReport, action: ReportAction, message: string, inDialog: boolean) => {
      setBusyId(report.id);
      setActionError(null);
      setConfirmError(null);

      try {
        await moderationApi.resolveReport(report.id, action);
        setConfirming(null);
        toast.show(message);
        setReloadToken((token) => token + 1);
      } catch (error) {
        const text =
          error instanceof ApiRequestError ? error.message : 'That action could not be completed.';
        // Keep the message inside the dialog when one is open, so the reader
        // sees it next to the button they just pressed.
        if (inDialog) setConfirmError(text);
        else setActionError(text);
      } finally {
        setBusyId(null);
      }
    },
    [toast],
  );

  return (
    <div className="space-y-5">
      <Tabs label="Report status" items={STATUS_TABS} value={filter} onChange={setFilter} />

      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading reports…
          </span>
          <ListSkeleton rows={3} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load reports"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.reports.length === 0 && (
        <EmptyState
          icon={filter === 'OPEN' ? 'check' : 'flag'}
          title={filter === 'OPEN' ? 'No open reports' : 'Nothing here'}
          description={
            filter === 'OPEN'
              ? 'The queue is clear. Reports filed by readers arrive here for review.'
              : 'No reports match this filter yet.'
          }
        />
      )}

      {state.status === 'ready' && state.reports.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {state.reports.map((report) => {
            const busy = busyId === report.id;
            const isOpen = report.status === 'OPEN';
            const isComment = report.targetType === 'COMMENT';

            return (
              <li key={report.id} className="space-y-3 p-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral" icon={isComment ? 'comment' : 'fileText'}>
                      {isComment ? 'Comment' : 'Article'}
                    </Badge>
                    <Badge tone="accent">{REASON_LABELS[report.reason] ?? report.reason}</Badge>
                    <Badge tone={STATUS_TONE[report.status] ?? 'neutral'}>
                      {report.status.replace('_', ' ').toLowerCase()}
                    </Badge>
                  </div>

                  <TargetSummary report={report} />

                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-faint">
                    <span>
                      Reported by{' '}
                      {report.reporter ? (
                        <Link
                          to={`/u/${encodeURIComponent(report.reporter.username)}`}
                          className="text-muted hover:text-ink"
                        >
                          @{report.reporter.username}
                        </Link>
                      ) : (
                        'a former member'
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={report.createdAt}>
                      {new Date(report.createdAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </time>
                  </p>
                </div>

                {isOpen && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="check"
                      pending={busy && confirming === null}
                      onClick={() => void resolve(report, 'DISMISS', 'Report dismissed.', false)}
                    >
                      Dismiss
                    </Button>

                    {isComment && (
                      <>
                        <Button
                          variant="danger"
                          size="sm"
                          icon="trash"
                          onClick={() => {
                            setConfirmError(null);
                            setConfirming({ report, action: 'DELETE_CONTENT' });
                          }}
                        >
                          Delete comment
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon="alert"
                          onClick={() => {
                            setConfirmError(null);
                            setConfirming({ report, action: 'WARN' });
                          }}
                        >
                          Warn author
                        </Button>
                      </>
                    )}

                    {!isComment && report.target?.type === 'ARTICLE' && (
                      <Link
                        to="/admin/publishing"
                        className={buttonClass({ variant: 'ghost', size: 'sm' })}
                      >
                        Unpublish in Publishing
                        <Icon name="arrowRight" className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {confirming && (
        <ConfirmDialog
          title={
            confirming.action === 'DELETE_CONTENT' ? 'Delete this comment?' : 'Warn the author?'
          }
          {...(confirming.report.target?.type === 'COMMENT'
            ? { description: confirming.report.target.content.slice(0, 120) }
            : {})}
          detail={
            confirming.action === 'DELETE_CONTENT' ? (
              <p>
                The comment is replaced with “Comment removed” for every reader and the article's
                comment count drops by one. The report is marked as actioned. This cannot be undone.
              </p>
            ) : (
              <p>
                A warning is recorded against the comment's author in the audit log and the report
                is marked as actioned. The comment itself stays visible.
              </p>
            )
          }
          confirmLabel={
            confirming.action === 'DELETE_CONTENT' ? 'Delete comment' : 'Record warning'
          }
          tone={confirming.action === 'DELETE_CONTENT' ? 'danger' : 'default'}
          pending={busyId === confirming.report.id}
          error={confirmError}
          onConfirm={() =>
            void resolve(
              confirming.report,
              confirming.action,
              confirming.action === 'DELETE_CONTENT' ? 'Comment removed.' : 'Warning recorded.',
              true,
            )
          }
          onCancel={() => {
            setConfirming(null);
            setConfirmError(null);
          }}
        />
      )}
    </div>
  );
}

function TargetSummary({ report }: { report: AdminReport }) {
  if (!report.target) {
    return <p className="text-sm text-faint italic">This content no longer exists.</p>;
  }

  if (report.target.type === 'ARTICLE') {
    return (
      <Link
        to={`/articles/${encodeURIComponent(report.target.slug)}`}
        className="block truncate font-medium text-ink transition-colors hover:text-accent"
      >
        {report.target.title}
      </Link>
    );
  }

  if (report.target.deleted) {
    return <p className="text-sm text-faint italic">Comment already removed</p>;
  }

  return (
    <blockquote className="border-l-2 border-line pl-3 text-sm text-muted">
      {report.target.content}
    </blockquote>
  );
}
