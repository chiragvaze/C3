import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as reviewApi from '../../features/reviews/review.api';
import * as publishingApi from '../../features/publishing/publishing.api';
import type { ClaimedArticle, Review, ReviewQueueItem } from '../../features/reviews/review.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { StatusPill } from '../../components/ui/StatusPill';
import { minutesRemaining, useNow } from '../../features/reviews/useNow';
import { FeaturedNominations } from '../../features/reviews/FeaturedNominations';

type Tab = 'available' | 'current' | 'completed' | 'nominations';

interface Data {
  available: ReviewQueueItem[];
  current: ClaimedArticle[];
  reviews: Review[];
}

type LoadState =
  { status: 'loading' } | { status: 'ready'; data: Data } | { status: 'error'; message: string };

/**
 * Reviewer dashboard (docs/UI-UX.md §9).
 *
 * Covers the sections reachable in this phase: Available, Current and
 * Completed. Featured Nominations belongs to the publishing phase.
 */
export function ReviewQueuePage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('available');
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      reviewApi.fetchAvailable(controller.signal),
      reviewApi.fetchMine(controller.signal),
    ])
      .then(([availableResult, mineResult]) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'ready',
          data: {
            available: availableResult.articles,
            current: mineResult.current,
            reviews: mineResult.reviews,
          },
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load the review queue.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  const handleClaim = useCallback(
    async (articleId: string) => {
      setBusyId(articleId);
      setNotice(null);
      setActionError(null);
      try {
        await reviewApi.claimArticle(articleId);
        void navigate(`/reviews/${articleId}`);
      } catch (error) {
        setActionError(
          error instanceof ApiRequestError ? error.message : 'Could not claim that article.',
        );
        setReloadToken((token) => token + 1);
      } finally {
        setBusyId(null);
      }
    },
    [navigate],
  );

  const handleRelease = useCallback(async (articleId: string) => {
    setBusyId(articleId);
    setNotice(null);
    setActionError(null);
    try {
      await reviewApi.releaseArticle(articleId);
      setNotice('Released. The article is back in the queue.');
      setReloadToken((token) => token + 1);
    } catch (error) {
      setActionError(
        error instanceof ApiRequestError ? error.message : 'Could not release that article.',
      );
    } finally {
      setBusyId(null);
    }
  }, []);

  /**
   * Nominate an article for Featured (docs/PRD.md §21).
   *
   * A reviewer's half of the workflow: this records the nomination and does
   * not feature anything — the administrator makes the final decision.
   */
  const handleNominate = useCallback(async (articleId: string) => {
    setBusyId(articleId);
    setNotice(null);
    setActionError(null);
    try {
      await publishingApi.setFeatured(articleId, true);
      setNotice('Nominated. An administrator will make the final decision.');
    } catch (error) {
      setActionError(
        error instanceof ApiRequestError ? error.message : 'Could not nominate that article.',
      );
    } finally {
      setBusyId(null);
    }
  }, []);

  const tabs: ReadonlyArray<{ id: Tab; label: string }> = [
    { id: 'available', label: 'Available' },
    { id: 'current', label: 'Currently reviewing' },
    { id: 'completed', label: 'Completed' },
    { id: 'nominations', label: 'Featured nominations' },
  ];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Review dashboard</h1>
        <p className="text-sm text-slate-600">
          Claim an article to review it. Claims expire, returning the article to the queue.
        </p>
      </header>

      <nav aria-label="Review sections" className="flex flex-wrap gap-2">
        {tabs.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={tab === option.id}
            onClick={() => {
              setTab(option.id);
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
          Loading the review queue…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && tab === 'available' && (
        <QueueList
          items={state.data.available}
          emptyMessage="No articles are waiting for review."
          renderAction={(item) => (
            <button
              type="button"
              disabled={busyId === item.articleId}
              onClick={() => void handleClaim(item.articleId)}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busyId === item.articleId ? 'Claiming…' : 'Claim'}
            </button>
          )}
        />
      )}

      {state.status === 'ready' && tab === 'current' && (
        <QueueList
          items={state.data.current}
          emptyMessage="You are not reviewing anything right now."
          renderMeta={(item) => <Deadline expiresAt={(item as ClaimedArticle).lockExpiresAt} />}
          renderAction={(item) => (
            <div className="flex gap-2">
              <Link
                to={`/reviews/${item.articleId}`}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Review
              </Link>
              <button
                type="button"
                disabled={busyId === item.articleId}
                onClick={() => void handleRelease(item.articleId)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {busyId === item.articleId ? 'Releasing…' : 'Release'}
              </button>
            </div>
          )}
        />
      )}

      {state.status === 'ready' && tab === 'completed' && (
        <CompletedList
          reviews={state.data.reviews}
          busyId={busyId}
          onNominate={(articleId) => void handleNominate(articleId)}
        />
      )}

      {tab === 'nominations' && <FeaturedNominations />}
    </div>
  );
}

function QueueList({
  items,
  emptyMessage,
  renderAction,
  renderMeta,
}: {
  items: ReviewQueueItem[];
  emptyMessage: string;
  renderAction: (item: ReviewQueueItem) => React.ReactNode;
  renderMeta?: (item: ReviewQueueItem) => React.ReactNode;
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
        {emptyMessage}
      </div>
    );
  }

  return (
    <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
      {items.map((item) => (
        <li key={item.articleId} className="flex flex-wrap items-center gap-4 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-slate-900">{item.title}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {item.author
                ? `${item.author.fullName} (@${item.author.username})`
                : 'Unknown author'}
              {' · '}
              {item.category?.name ?? 'No category'}
              {' · '}
              {new Date(item.submittedAt).toLocaleDateString()}
            </p>
            {renderMeta?.(item)}
          </div>

          <StatusPill tone="neutral">{item.status.replace(/_/g, ' ').toLowerCase()}</StatusPill>
          {item.lockExpiredAt && <StatusPill tone="negative">Lock expired</StatusPill>}

          {renderAction(item)}
        </li>
      ))}
    </ul>
  );
}

function Deadline({ expiresAt }: { expiresAt: string }) {
  const now = useNow();
  const minutes = minutesRemaining(expiresAt, now);

  return (
    <p className="mt-0.5 text-xs text-slate-600">
      {minutes > 0 ? `Lock expires in ${String(minutes)} min` : 'Lock has expired'}
    </p>
  );
}

function CompletedList({
  reviews,
  busyId,
  onNominate,
}: {
  reviews: Review[];
  busyId: string | null;
  onNominate: (articleId: string) => void;
}) {
  if (reviews.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
        You have not completed any reviews yet.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
      {reviews.map((review) => (
        <li key={review.id} className="space-y-1 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill tone={review.decision === 'APPROVE' ? 'positive' : 'negative'}>
              {review.decision.replace(/_/g, ' ').toLowerCase()}
            </StatusPill>
            <span className="text-xs text-slate-500">
              {new Date(review.createdAt).toLocaleString()} · {review.inlineComments.length} inline
              comment
              {review.inlineComments.length === 1 ? '' : 's'}
            </span>

            {/* Only an approved article can be put forward
                (docs/PRD.md §21). The server checks this again. */}
            {review.decision === 'APPROVE' && (
              <button
                type="button"
                disabled={busyId === review.articleId}
                onClick={() => {
                  onNominate(review.articleId);
                }}
                className="ml-auto rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {busyId === review.articleId ? 'Nominating…' : 'Nominate for Featured'}
              </button>
            )}
          </div>
          {review.overallFeedback && (
            <p className="text-sm text-slate-700">{review.overallFeedback}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
