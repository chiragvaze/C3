import { useCallback, useEffect, useState } from 'react';
import * as publishingApi from './publishing.api';
import { ScheduleDialog } from './ScheduleDialog';
import type { AdminArticle } from './publishing.types';
import { statusLabel, statusTone } from '../articles/articleStatus';
import { useAuth } from '../auth/useAuth';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';

/**
 * "Ready to publish" for a reviewer an administrator has granted publishing
 * permission (docs/SECURITY.md §6.3).
 *
 * Publish now, schedule, reschedule and cancel a schedule — on approved work
 * only. Unpublishing and the featured decision stay on the administrator's
 * dashboard. The reviewer's own articles are listed but not actionable: the
 * server refuses them, and the row says why rather than offering a button
 * that can only fail.
 */

/** Mirrors `PUBLISH_MAX_SCHEDULE_DAYS`; the server is the authority. */
const MAX_SCHEDULE_DAYS = 365;

type View = 'APPROVED' | 'SCHEDULED';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: AdminArticle[] }
  | { status: 'error'; message: string };

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError ? error.message : fallback;
}

export function ReviewerPublishingQueue() {
  const { user } = useAuth();
  const [view, setView] = useState<View>('APPROVED');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState<AdminArticle | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<AdminArticle | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    publishingApi
      .fetchPublishable(view, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', message: errorMessage(error, 'Could not load the queue.') });
      });

    return () => {
      controller.abort();
    };
  }, [view, reloadToken]);

  const confirmPublish = useCallback(async () => {
    const article = publishing;
    if (!article) return;
    setBusyId(article.id);
    setPublishError(null);
    try {
      await publishingApi.publishArticle(article.id);
      setPublishing(null);
      setNotice(`“${article.title}” is now published.`);
      setReloadToken((token) => token + 1);
    } catch (error) {
      setPublishError(errorMessage(error, 'Could not publish that article.'));
    } finally {
      setBusyId(null);
    }
  }, [publishing]);

  const submitSchedule = useCallback(
    async (isoInstant: string) => {
      const article = scheduling;
      if (!article) return;
      setBusyId(article.id);
      setScheduleError(null);
      try {
        await publishingApi.scheduleArticle(article.id, isoInstant);
        setScheduling(null);
        setNotice(`“${article.title}” is scheduled for ${new Date(isoInstant).toLocaleString()}.`);
        setReloadToken((token) => token + 1);
      } catch (error) {
        setScheduleError(errorMessage(error, 'Could not schedule that article.'));
      } finally {
        setBusyId(null);
      }
    },
    [scheduling],
  );

  async function cancelSchedule(article: AdminArticle) {
    setBusyId(article.id);
    setNotice(null);
    setActionError(null);
    try {
      await publishingApi.cancelSchedule(article.id);
      setNotice(
        `The schedule for “${article.title}” was cancelled. It is approved and unpublished.`,
      );
      setReloadToken((token) => token + 1);
    } catch (error) {
      setActionError(errorMessage(error, 'Could not cancel that schedule.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">
        An administrator has granted you publishing permission. You can publish or schedule approved
        articles — except your own. Unpublishing stays with administrators.
      </p>

      <Tabs
        label="Publishing queue"
        value={view}
        onChange={(next) => {
          setView(next);
          setNotice(null);
          setActionError(null);
        }}
        items={[
          { value: 'APPROVED' as const, label: 'Approved' },
          { value: 'SCHEDULED' as const, label: 'Scheduled' },
        ]}
      />

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading articles…
          </span>
          <ListSkeleton rows={2} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load the publishing queue"
          message={state.message}
          onRetry={() => {
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.articles.length === 0 && (
        <EmptyState
          icon={view === 'APPROVED' ? 'check' : 'clock'}
          title={view === 'APPROVED' ? 'Nothing waiting to be published' : 'Nothing scheduled'}
          description={
            view === 'APPROVED'
              ? 'Articles appear here once a reviewer approves them.'
              : 'Scheduled articles stay private until their time arrives.'
          }
        />
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {state.articles.map((article) => {
            const own = article.author?.id === user?.id;
            return (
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
                    {article.publication.scheduledAt && article.status === 'SCHEDULED' && (
                      <>
                        {' · '}
                        Goes live {new Date(article.publication.scheduledAt).toLocaleString()}
                      </>
                    )}
                  </p>
                  {own && (
                    <p className="mt-1 text-xs text-faint">
                      You wrote this article, so someone else must publish it.
                    </p>
                  )}
                </div>

                <Badge tone={statusTone(article.status)}>{statusLabel(article.status)}</Badge>

                {!own && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      icon="send"
                      disabled={busyId !== null}
                      onClick={() => {
                        setPublishError(null);
                        setPublishing(article);
                      }}
                    >
                      {article.status === 'SCHEDULED' ? 'Publish now' : 'Publish'}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="clock"
                      disabled={busyId !== null}
                      onClick={() => {
                        setScheduleError(null);
                        setScheduling(article);
                      }}
                    >
                      {article.status === 'SCHEDULED' ? 'Reschedule' : 'Schedule'}
                    </Button>
                    {article.status === 'SCHEDULED' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        pending={busyId === article.id}
                        disabled={busyId !== null && busyId !== article.id}
                        onClick={() => void cancelSchedule(article)}
                      >
                        Cancel schedule
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {publishing && (
        <ConfirmDialog
          title="Publish this article now?"
          description={publishing.title}
          detail={
            <p>
              It becomes public immediately and stays in the archive. Only an administrator can
              unpublish it afterwards.
            </p>
          }
          confirmLabel="Publish now"
          tone="default"
          pending={busyId === publishing.id}
          error={publishError}
          onConfirm={() => void confirmPublish()}
          onCancel={() => {
            setPublishing(null);
          }}
        />
      )}

      {scheduling && (
        <ScheduleDialog
          title={`Schedule “${scheduling.title}”`}
          initialValue={scheduling.publication.scheduledAt}
          submitting={busyId === scheduling.id}
          error={scheduleError}
          maxDays={MAX_SCHEDULE_DAYS}
          onSubmit={(iso) => void submitSchedule(iso)}
          onCancel={() => {
            setScheduling(null);
          }}
        />
      )}
    </div>
  );
}
