import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import * as reviewApi from '../../features/reviews/review.api';
import * as publishingApi from '../../features/publishing/publishing.api';
import type { ClaimedArticle, Review, ReviewQueueItem } from '../../features/reviews/review.types';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClass } from '../../components/ui/buttonStyles';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { ListSkeleton } from '../../components/ui/Skeleton';
import type { IconName } from '../../components/ui/Icon';
import { Badge } from '../../components/ui/Badge';
import { minutesRemaining, useNow } from '../../features/reviews/useNow';
import { FeaturedNominations } from '../../features/reviews/FeaturedNominations';
import { ReviewerPublishingQueue } from '../../features/publishing/ReviewerPublishingQueue';
import { useAuth } from '../../features/auth/useAuth';

type Tab = 'available' | 'current' | 'completed' | 'nominations' | 'publish';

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
  const location = useLocation();
  const { user } = useAuth();
  // A reviewer with an administrator's publishing grant gets a publishing
  // queue here; administrators use the Publishing dashboard instead.
  const canPublishHere = user?.role === 'REVIEWER' && user.permissions?.canPublish === true;
  const requestedTab = (location.state as { tab?: unknown } | null)?.tab;
  const [tab, setTab] = useState<Tab>(
    requestedTab === 'publish' && canPublishHere ? 'publish' : 'available',
  );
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
    ...(canPublishHere ? [{ id: 'publish' as const, label: 'Ready to publish' }] : []),
  ];

  // Permission revoked while this page was open: leave the vanished tab.
  const activeTab: Tab = tab === 'publish' && !canPublishHere ? 'available' : tab;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Reviewing"
        title="Review dashboard"
        description={
          user?.role === 'REVIEWER' && user.permissions?.canPublish !== true
            ? 'Claim an article to review it. Claims expire, returning the article to the queue. Approved articles are published by an administrator or a reviewer with publishing permission.'
            : 'Claim an article to review it. Claims expire, returning the article to the queue.'
        }
      />

      <Tabs
        label="Review sections"
        value={activeTab}
        onChange={setTab}
        items={tabs.map((option) => ({ value: option.id, label: option.label }))}
      />

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading the review queue…
          </span>
          <ListSkeleton rows={3} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState title="Could not load the review queue" message={state.message} />
      )}

      {state.status === 'ready' && activeTab === 'available' && (
        <QueueList
          items={state.data.available}
          emptyIcon="inbox"
          emptyTitle="Nothing waiting for review"
          emptyMessage="Submitted articles arrive here. Claiming one locks it to you until you decide or the lock expires."
          renderAction={(item) => (
            <Button
              variant="primary"
              size="sm"
              pending={busyId === item.articleId}
              onClick={() => void handleClaim(item.articleId)}
            >
              Claim
            </Button>
          )}
        />
      )}

      {state.status === 'ready' && activeTab === 'current' && (
        <QueueList
          items={state.data.current}
          emptyIcon="clock"
          emptyTitle="Nothing claimed"
          emptyMessage="Claim an article from Available and it appears here with its deadline."
          renderMeta={(item) => <Deadline expiresAt={(item as ClaimedArticle).lockExpiresAt} />}
          renderAction={(item) => (
            <div className="flex gap-2">
              <Link
                to={`/reviews/${item.articleId}`}
                className={buttonClass({ variant: 'primary', size: 'sm' })}
              >
                Review
              </Link>
              <Button
                variant="secondary"
                size="sm"
                pending={busyId === item.articleId}
                onClick={() => void handleRelease(item.articleId)}
              >
                Release
              </Button>
            </div>
          )}
        />
      )}

      {state.status === 'ready' && activeTab === 'completed' && (
        <CompletedList
          reviews={state.data.reviews}
          busyId={busyId}
          onNominate={(articleId) => void handleNominate(articleId)}
        />
      )}

      {activeTab === 'nominations' && <FeaturedNominations />}
      {activeTab === 'publish' && <ReviewerPublishingQueue />}
    </div>
  );
}

function QueueList({
  items,
  emptyIcon,
  emptyTitle,
  emptyMessage,
  renderAction,
  renderMeta,
}: {
  items: ReviewQueueItem[];
  emptyIcon: IconName;
  emptyTitle: string;
  emptyMessage: string;
  renderAction: (item: ReviewQueueItem) => React.ReactNode;
  renderMeta?: (item: ReviewQueueItem) => React.ReactNode;
}) {
  if (items.length === 0) {
    return <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyMessage} />;
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {items.map((item) => (
        <li
          key={item.articleId}
          className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-medium text-ink">{item.title}</p>
              <Badge tone="neutral">{item.status.replace(/_/g, ' ').toLowerCase()}</Badge>
              {item.lockExpiredAt && <Badge tone="negative">Lock expired</Badge>}
            </div>

            <p className="mt-1 text-xs text-muted">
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

          <div className="shrink-0">{renderAction(item)}</div>
        </li>
      ))}
    </ul>
  );
}

function Deadline({ expiresAt }: { expiresAt: string }) {
  const now = useNow();
  const minutes = minutesRemaining(expiresAt, now);

  return (
    <p className="mt-0.5 text-xs text-muted">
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
      <EmptyState
        icon="check"
        title="No completed reviews yet"
        description="Decisions you submit — approve, request changes or reject — are listed here with the feedback you left."
      />
    );
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {reviews.map((review) => (
        <li key={review.id} className="space-y-1.5 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={review.decision === 'APPROVE' ? 'positive' : 'negative'}>
              {review.decision.replace(/_/g, ' ').toLowerCase()}
            </Badge>
            <span className="text-xs text-muted">
              {new Date(review.createdAt).toLocaleString()} · {review.inlineComments.length} inline
              comment
              {review.inlineComments.length === 1 ? '' : 's'}
            </span>

            {/* Only an approved article can be put forward
                (docs/PRD.md §21). The server checks this again. */}
            {review.decision === 'APPROVE' && (
              <span className="ml-auto">
                <Button
                  variant="secondary"
                  size="sm"
                  icon="star"
                  pending={busyId === review.articleId}
                  onClick={() => {
                    onNominate(review.articleId);
                  }}
                >
                  Nominate for Featured
                </Button>
              </span>
            )}
          </div>
          {review.overallFeedback && <p className="text-sm text-ink">{review.overallFeedback}</p>}
        </li>
      ))}
    </ul>
  );
}
