import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as publishingApi from '../../features/publishing/publishing.api';
import { ScheduleDialog } from '../../features/publishing/ScheduleDialog';
import type { AdminArticle } from '../../features/publishing/publishing.types';
import type { ArticleStatus } from '../../features/articles/article.types';
import { statusLabel, statusTone } from '../../features/articles/articleStatus';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';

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
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Publishing</h1>
        <p className="text-sm text-slate-600">
          Publish approved articles now or schedule them. Scheduled articles stay private until
          their time arrives.
        </p>
      </header>

      <nav aria-label="Publishing sections" className="flex flex-wrap gap-2">
        {TABS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={tab === option.id}
            onClick={() => {
              setTab(option.id);
              setNotice(null);
              setActionError(null);
            }}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
              tab === option.id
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
          Loading articles…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.articles.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
          {emptyMessage(tab)}
        </div>
      )}

      {state.status === 'ready' && state.articles.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {state.articles.map((article) => (
            <li key={article.id} className="space-y-3 px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate font-medium text-slate-900">{article.title}</p>
                  <p className="text-xs text-slate-500">
                    {article.author
                      ? `${article.author.fullName} (@${article.author.username})`
                      : 'Unknown author'}
                    {' · '}
                    {article.category?.name ?? 'No category'}
                  </p>
                  <PublicationMeta article={article} />
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <StatusPill tone={statusTone(article.status)}>
                    {statusLabel(article.status)}
                  </StatusPill>
                  {article.featured.isFeatured && <StatusPill tone="positive">Featured</StatusPill>}
                  {article.featured.nominationStatus === 'PENDING' && (
                    <StatusPill tone="neutral">Nominated</StatusPill>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(article.status === 'APPROVED' || article.status === 'SCHEDULED') && (
                  <button
                    type="button"
                    disabled={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.publishArticle(article.id),
                        `“${article.title}” is now published.`,
                      )
                    }
                    className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {busyId === article.id ? 'Working…' : 'Publish now'}
                  </button>
                )}

                {(article.status === 'APPROVED' || article.status === 'SCHEDULED') && (
                  <button
                    type="button"
                    disabled={busyId === article.id}
                    onClick={() => {
                      setScheduleError(null);
                      setScheduling(article);
                    }}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {article.status === 'SCHEDULED' ? 'Reschedule' : 'Schedule'}
                  </button>
                )}

                {article.status === 'SCHEDULED' && (
                  <button
                    type="button"
                    disabled={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.cancelSchedule(article.id),
                        `Scheduled publication cancelled for “${article.title}”.`,
                      )
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Cancel schedule
                  </button>
                )}

                {article.status === 'PUBLISHED' && (
                  <>
                    <Link
                      to={`/articles/${encodeURIComponent(article.slug)}`}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      View
                    </Link>
                    <button
                      type="button"
                      disabled={busyId === article.id}
                      onClick={() =>
                        void runAction(
                          article.id,
                          () => publishingApi.unpublishArticle(article.id),
                          `“${article.title}” has been unpublished.`,
                        )
                      }
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      Unpublish
                    </button>
                  </>
                )}

                {/* The administrator's half of the featured workflow
                    (docs/PRD.md §21). */}
                {article.featured.isFeatured ? (
                  <button
                    type="button"
                    disabled={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.setFeatured(article.id, false),
                        `“${article.title}” is no longer featured.`,
                      )
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Unfeature
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === article.id}
                    onClick={() =>
                      void runAction(
                        article.id,
                        () => publishingApi.setFeatured(article.id, true),
                        `“${article.title}” is now featured.`,
                      )
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {article.featured.nominationStatus === 'PENDING'
                      ? 'Approve feature'
                      : 'Feature'}
                  </button>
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
    </div>
  );
}

function PublicationMeta({ article }: { article: AdminArticle }) {
  const { scheduledAt, publishedAt, unpublishedAt } = article.publication;

  if (article.status === 'SCHEDULED' && scheduledAt) {
    return (
      <p className="text-xs text-slate-600">
        Goes live <time dateTime={scheduledAt}>{new Date(scheduledAt).toLocaleString()}</time>
      </p>
    );
  }

  if (article.status === 'PUBLISHED' && publishedAt) {
    return (
      <p className="text-xs text-slate-600">
        Published <time dateTime={publishedAt}>{new Date(publishedAt).toLocaleString()}</time>
      </p>
    );
  }

  if (article.status === 'UNPUBLISHED' && unpublishedAt) {
    return (
      <p className="text-xs text-slate-600">
        Unpublished <time dateTime={unpublishedAt}>{new Date(unpublishedAt).toLocaleString()}</time>
      </p>
    );
  }

  return null;
}

function emptyMessage(tab: Tab): string {
  switch (tab) {
    case 'approved':
      return 'No approved articles are waiting to be published.';
    case 'scheduled':
      return 'Nothing is scheduled for publication.';
    case 'published':
      return 'No articles have been published yet.';
    case 'nominations':
      return 'No reviewer has nominated an article for Featured.';
  }
}
