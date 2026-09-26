import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as moderationApi from './moderation.api';
import type { AuditLogEntry } from './moderation.types';
import { ApiRequestError } from '../../services/apiClient';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { TableSkeleton } from '../../components/ui/Skeleton';

/**
 * The read-only admin audit-log viewer (docs/PRD.md §45, docs/SECURITY.md §20).
 *
 * There is no action here beyond paging — the viewer has no write path.
 *
 * Two presentations of the same rows: a table from `md` up, and stacked cards
 * below it. A four-column table on a phone either overflows the page or
 * squeezes every column to nothing, and this log is read on phones by whoever
 * is on call (docs/UI-UX.md §16).
 */

const PAGE_SIZE = 20;

/** Actions that changed what the public can see are worth spotting quickly. */
const ACTION_TONE: Record<string, BadgeTone> = {
  ARTICLE_PUBLISHED: 'positive',
  ARTICLE_UNPUBLISHED: 'negative',
  ARTICLE_FEATURED: 'highlight',
  ARTICLE_UNFEATURED: 'neutral',
  REPORT_ACTION_TAKEN: 'warning',
  REPORT_DISMISSED: 'neutral',
  REMOVAL_REQUEST_APPROVED: 'negative',
  REMOVAL_REQUEST_REJECTED: 'neutral',
  USER_WARNED: 'warning',
  REVIEW_LOCK_OVERRIDDEN: 'warning',
  TEACHER_APPROVED: 'positive',
  TEACHER_REJECTED: 'neutral',
  REVIEWER_GRANTED: 'accent',
  REVIEWER_REVOKED: 'neutral',
  USER_ARCHIVED: 'negative',
  USER_RESTORED: 'positive',
};

function humanAction(action: string): string {
  return action.toLowerCase().replace(/_/g, ' ');
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; logs: AuditLogEntry[]; total: number }
  | { status: 'error'; message: string };

export function AuditLogTab() {
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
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
  }, [page, reloadToken]);

  const totalPages = state.status === 'ready' ? Math.ceil(state.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-5">
      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading the audit log…
          </span>
          <TableSkeleton rows={6} columns={4} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load the audit log"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.logs.length === 0 && (
        <EmptyState
          icon="archive"
          title="No administrative actions recorded yet"
          description="Publishing decisions, review overrides and moderation actions are appended here as they happen. The log is append-only and cannot be edited."
        />
      )}

      {state.status === 'ready' && state.logs.length > 0 && (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-line bg-surface md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Administrative and reviewer action history</caption>
              <thead className="border-b border-line bg-subtle/60 text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    When
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Actor
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Action
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    Target
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.logs.map((entry) => (
                  <tr key={entry.id} className="align-top">
                    <td className="px-4 py-3 whitespace-nowrap text-muted">
                      {new Date(entry.createdAt).toLocaleString(undefined, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      {entry.actor ? (
                        <Link
                          to={`/u/${encodeURIComponent(entry.actor.username)}`}
                          className="text-ink hover:text-accent"
                        >
                          @{entry.actor.username}
                        </Link>
                      ) : (
                        <span className="text-muted">Former member</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={ACTION_TONE[entry.action] ?? 'neutral'}>
                        {humanAction(entry.action)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      <span className="block">{entry.targetType.toLowerCase()}</span>
                      <span className="font-mono text-faint">{entry.targetId}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface md:hidden">
            {state.logs.map((entry) => (
              <li key={entry.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={ACTION_TONE[entry.action] ?? 'neutral'}>
                    {humanAction(entry.action)}
                  </Badge>
                  <span className="text-xs text-faint">
                    {new Date(entry.createdAt).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>

                <p className="text-sm text-ink">
                  {entry.actor ? `@${entry.actor.username}` : 'Former member'}
                </p>

                <p className="text-xs text-muted">
                  {entry.targetType.toLowerCase()} ·{' '}
                  <span className="font-mono text-faint">{entry.targetId}</span>
                </p>
              </li>
            ))}
          </ul>
        </>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        label="Audit log pages"
        onChange={(next) => {
          setState({ status: 'loading' });
          setPage(next);
        }}
      />
    </div>
  );
}
