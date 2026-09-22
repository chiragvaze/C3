import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as publishingApi from '../../features/publishing/publishing.api';
import { ScheduleDialog } from '../../features/publishing/ScheduleDialog';
import type { AdminArticle } from '../../features/publishing/publishing.types';
import type { ArticleStatus } from '../../features/articles/article.types';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import type { IconName } from '../../components/ui/Icon';
import { Badge } from '../../components/ui/Badge';

/**
 * Admin publishing dashboard (docs/DEVELOPMENT-PLAN.md Phase 7,
 * docs/UI-UX.md §9).
 *
 * Covers exactly the publishing surface: publish, schedule, reschedule,
 * cancel, unpublish and the featured decision. User management, categories,
 * reports and the rest of the admin dashboard belong to the admin phase.
 */

/** Schedule ceiling mirrored from `PUBLISH_MAX_SCHEDULE_DAYS`; the server is the authority. */
const MAX_SCHEDULE_DAYS = 365;

type Tab = 'approved' | 'scheduled' | 'published' | 'nominations';

const TABS: ReadonlyArray<{ id: Tab; label: string; status?: ArticleStatus }> = [
  { id: 'approved', label: 'Ready to publish', status: 'APPROVED' },
  { id: 'scheduled', label: 'Scheduled', status: 'SCHEDULED' },
  { id: 'published', label: 'Published', status: 'PUBLISHED' },
  { id: 'nominations', label: 'Featured nominations' },
];

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; articles: AdminArticle[] }
  | { status: 'error'; message: string };

export function PublishingPage() {
  const [tab, setTab] = useState<Tab>('approved');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<AdminArticle | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [unpublishing, setUnpublishing] = useState<AdminArticle | null>(null);
  const [unpublishError, setUnpublishError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });

    const active = TABS.find((option) => option.id === tab);
    const load =
      tab === 'nominations'
        ? publishingApi.fetchNominations(controller.signal)
        : publishingApi.fetchAdminArticles(
            { status: active?.status, limit: 50 },
            controller.signal,
          );

    load
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', articles: result.articles });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load the article queue.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [tab, reloadToken]);

  const runAction = useCallback(
    async (articleId: string, action: () => Promise<unknown>, message: string) => {
      setBusyId(articleId);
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

  /**
   * Unpublishing takes an article off every public surface at once, so it
   * confirms first and reports failure inside the dialog.
   */
  const handleUnpublish = useCallback(async () => {
    const article = unpublishing;
    if (!article) return;

    setBusyId(article.id);
    setUnpublishError(null);

    try {
      await publishingApi.unpublishArticle(article.id);
      setUnpublishing(null);
      setNotice(`“${article.title}” has been unpublished.`);
      setReloadToken((token) => token + 1);
    } catch (error) {
      setUnpublishError(
        error instanceof ApiRequestError ? error.message : 'Could not unpublish that article.',
      );
    } finally {
      setBusyId(null);
    }
  }, [unpublishing]);

  const handleSchedule = useCallback(
    async (isoInstant: string) => {
      if (!scheduling) return;

      const article = scheduling;
      setBusyId(article.id);
      setScheduleError(null);

      try {
        await publishingApi.scheduleArticle(article.id, isoInstant);
        setScheduling(null);
        setNotice(`“${article.title}” is scheduled for ${new Date(isoInstant).toLocaleString()}.`);
        setReloadToken((token) => token + 1);
      } catch (error) {
        setScheduleError(
          error instanceof ApiRequestError ? error.message : 'Could not schedule that article.',
        );
      } finally {
        setBusyId(null);
      }
    },
    [scheduling],
  );

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Administration"
        title="Publishing"
        description="Publish approved articles now or schedule them. Scheduled articles stay private until their time arrives."
      />

      <Tabs
        label="Publishing sections"
        value={tab}
        onChange={(value) => {
          setTab(value);
          setNotice(null);
          setActionError(null);
        }}
        items={TABS.map((option) => ({ value: option.id, label: option.label }))}
      />

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading articles…
          </span>
          <ListSkeleton rows={3} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load the queue"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.articles.length === 0 && (
        <EmptyState icon={emptyIcon(tab)} title={emptyTitle(tab)} description={emptyMessage(tab)} />
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {state.articles.map((article) => (
            <li key={article.id} className="space-y-3 px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate font-medium text-ink">{article.title}</p>
                  <p className="text-xs text-muted">
                    {article.author
                      ? `${article.author.fullName} (@${article.author.username})`
                      : 'Unknown author'}
                    {' · '}
                    {article.category?.name ?? 'No category'}
                  </p>
                  <PublicationMeta article={article} />
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Badge tone={statusTone(article.status)}>{statusLabel(article.status)}</Badge>
                  {article.featured.isFeatured && <Badge tone="positive">Featured</Badge>}
                  {article.featured.nominationStatus === 'PENDING' && (
                    <Badge tone="neutral">Nominated</Badge>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(article.status === 'APPROVED' || article.status === 'SCHEDULED') && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon="send"
                    pending={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.publishArticle(article.id),
                        `“${article.title}” is now published.`,
                      )
                    }
                  >
                    Publish now
                  </Button>
                )}

                {(article.status === 'APPROVED' || article.status === 'SCHEDULED') && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="calendar"
                    disabled={busyId === article.id}
                    onClick={() => {
                      setScheduleError(null);
                      setScheduling(article);
                    }}
                  >
                    {article.status === 'SCHEDULED' ? 'Reschedule' : 'Schedule'}
                  </Button>
                )}

                {article.status === 'SCHEDULED' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    pending={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.cancelSchedule(article.id),
                        `Scheduled publication cancelled for “${article.title}”.`,
                      )
                    }
                  >
                    Cancel schedule
                  </Button>
                )}

                {article.status === 'PUBLISHED' && (
                  <>
                    <Link
                      to={`/articles/${encodeURIComponent(article.slug)}`}
                      className={buttonClass({ variant: 'ghost', size: 'sm' })}
                    >
                      View
                    </Link>
                    <Button
                      variant="danger"
                      size="sm"
                      icon="eyeOff"
                      onClick={() => {
                        setUnpublishError(null);
                        setUnpublishing(article);
                      }}
                    >
                      Unpublish
                    </Button>
                  </>
                )}

                {/* The administrator's half of the featured workflow
                    (docs/PRD.md §21). */}
                {article.featured.isFeatured ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    pending={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.setFeatured(article.id, false),
                        `“${article.title}” is no longer featured.`,
                      )
                    }
                  >
                    Unfeature
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="star"
                    pending={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.setFeatured(article.id, true),
                        `“${article.title}” is now featured.`,
                      )
                    }
                  >
                    {article.featured.nominationStatus === 'PENDING'
                      ? 'Approve feature'
                      : 'Feature'}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {scheduling && (
        <ScheduleDialog
          title={scheduling.title}
          initialValue={scheduling.publication.scheduledAt}
          submitting={busyId === scheduling.id}
          error={scheduleError}
          maxDays={MAX_SCHEDULE_DAYS}
          onSubmit={(iso) => void handleSchedule(iso)}
          onCancel={() => {
            setScheduling(null);
            setScheduleError(null);
          }}
        />
      )}

      {unpublishing && (
        <ConfirmDialog
          title="Unpublish this article?"
          description={unpublishing.title}
          detail={
            <p>
              It leaves Explore, Trending, Featured and every feed immediately. Its record, slug and
              original publication date stay in the archive, and republishing is not part of the
              workflow.
            </p>
          }
          confirmLabel="Unpublish"
          tone="danger"
          pending={busyId === unpublishing.id}
          error={unpublishError}
          onConfirm={() => void handleUnpublish()}
          onCancel={() => {
            setUnpublishing(null);
            setUnpublishError(null);
          }}
        />
      )}
    </div>
  );
}

function PublicationMeta({ article }: { article: AdminArticle }) {
  const { scheduledAt, publishedAt, unpublishedAt } = article.publication;

  if (article.status === 'SCHEDULED' && scheduledAt) {
    return (
      <p className="text-xs text-muted">
        Goes live <time dateTime={scheduledAt}>{new Date(scheduledAt).toLocaleString()}</time>
      </p>
    );
  }

  if (article.status === 'PUBLISHED' && publishedAt) {
    return (
      <p className="text-xs text-muted">
        Published <time dateTime={publishedAt}>{new Date(publishedAt).toLocaleString()}</time>
      </p>
    );
  }

  if (article.status === 'UNPUBLISHED' && unpublishedAt) {
    return (
      <p className="text-xs text-muted">
        Unpublished <time dateTime={unpublishedAt}>{new Date(unpublishedAt).toLocaleString()}</time>
      </p>
    );
  }

  return null;
}

function emptyTitle(tab: Tab): string {
  switch (tab) {
    case 'approved':
      return 'Nothing waiting to publish';
    case 'scheduled':
      return 'Nothing scheduled';
    case 'published':
      return 'Nothing published yet';
    case 'nominations':
      return 'No featured nominations';
  }
}

function emptyMessage(tab: Tab): string {
  switch (tab) {
    case 'approved':
      return 'Approved articles land here for an administrator to publish now or schedule.';
    case 'scheduled':
      return 'Scheduled articles stay private until their time arrives, then publish automatically.';
    case 'published':
      return 'Once an article is published it appears here, and on every public surface.';
    case 'nominations':
      return 'Reviewers nominate articles for Featured; an administrator makes the final call.';
  }
}

function emptyIcon(tab: Tab): IconName {
  switch (tab) {
    case 'approved':
      return 'send';
    case 'scheduled':
      return 'calendar';
    case 'published':
      return 'bookOpen';
    case 'nominations':
      return 'star';
  }
}
