import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as commentApi from './comment.api';
import { CommentForm } from './CommentForm';
import { CommentThread } from './CommentThread';
import { ReportDialog } from '../engagement/ReportDialog';
import { useAuth } from '../auth/useAuth';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Pagination } from '../../components/ui/Pagination';
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton';
import type { Comment, CommentThread as CommentThreadModel } from './comment.types';

/**
 * The discussion on an article (docs/UI-UX.md §6, §11).
 *
 * Anyone may read it. Posting, replying, liking and reporting require a
 * session; an anonymous reader gets a sign-in prompt in place of the form
 * rather than a rejected request (docs/USER-FLOWS.md §1).
 */

const PAGE_SIZE = 20;

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; threads: CommentThreadModel[]; total: number; totalComments: number }
  | { status: 'error'; message: string };

interface CommentListProps {
  articleId: string;
  /** Lets the article page keep its comment count in step. */
  onCountChange?: (total: number) => void;
}

export function CommentList({ articleId, onCountChange }: CommentListProps) {
  const { status: authStatus } = useAuth();
  const isAuthenticated = authStatus === 'authenticated';

  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [signInPrompt, setSignInPrompt] = useState(false);
  const [reporting, setReporting] = useState<Comment | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    commentApi
      .fetchComments(articleId, { page, limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'ready',
          threads: result.comments,
          total: result.total,
          totalComments: result.totalComments,
        });
        onCountChange?.(result.totalComments);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message:
            error instanceof ApiRequestError ? error.message : 'Could not load the discussion.',
        });
      });

    return () => {
      controller.abort();
    };
    // `onCountChange` is intentionally excluded: it is a notification, not an
    // input to the fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId, page, reloadToken]);

  const reload = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  const requireSignIn = useCallback(() => {
    setSignInPrompt(true);
    setActionError(null);
  }, []);

  const handlePost = useCallback(
    async (content: string) => {
      try {
        await commentApi.createComment(articleId, content);
        reload();
      } catch (error) {
        throw new Error(
          error instanceof ApiRequestError ? error.message : 'Could not post that comment.',
        );
      }
    },
    [articleId, reload],
  );

  const handleReply = useCallback(
    async (parentCommentId: string, content: string) => {
      try {
        await commentApi.createComment(articleId, content, parentCommentId);
        reload();
      } catch (error) {
        throw new Error(
          error instanceof ApiRequestError ? error.message : 'Could not post that reply.',
        );
      }
    },
    [articleId, reload],
  );

  const totalPages = state.status === 'ready' ? Math.ceil(state.total / PAGE_SIZE) : 0;

  return (
    <section className="space-y-5" aria-labelledby="discussion-heading">
      <h2
        id="discussion-heading"
        className="flex items-baseline gap-2 font-display text-xl font-semibold tracking-tight text-ink"
      >
        Discussion
        {state.status === 'ready' && (
          <span className="text-sm font-normal text-muted tabular-nums">{state.totalComments}</span>
        )}
      </h2>

      {isAuthenticated ? (
        <CommentForm placeholder="Add a comment" submitLabel="Post comment" onSubmit={handlePost} />
      ) : (
        <div className="rounded-xl border border-line bg-subtle/60 px-4 py-3 text-sm text-muted">
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>{' '}
          to join the discussion.
        </div>
      )}

      {signInPrompt && (
        <Alert tone="info">
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>{' '}
          to like, reply to or report a comment.
        </Alert>
      )}

      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true" className="space-y-4">
          <span className="sr-only" role="status">
            Loading the discussion…
          </span>
          {Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="flex gap-3">
              <Skeleton className="h-8 w-8 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-40" />
                <SkeletonText lines={2} />
              </div>
            </div>
          ))}
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load the discussion"
          message={state.message}
          onRetry={reload}
        />
      )}

      {state.status === 'ready' && state.threads.length === 0 && (
        <EmptyState
          icon="comment"
          size="compact"
          title="No comments yet"
          description={
            isAuthenticated
              ? 'Be the first to respond — replies stay one level deep, so threads remain readable.'
              : 'Sign in to be the first to respond.'
          }
        />
      )}

      {state.status === 'ready' && state.threads.length > 0 && (
        <ul className="divide-y divide-line">
          {state.threads.map((thread) => (
            <CommentThread
              key={thread.id}
              thread={thread}
              onRequireSignIn={requireSignIn}
              onReply={handleReply}
              onChanged={reload}
              onReport={setReporting}
              onError={setActionError}
            />
          ))}
        </ul>
      )}

      <Pagination
        page={page}
        totalPages={totalPages}
        label="Comment pages"
        onChange={(next) => {
          setState({ status: 'loading' });
          setPage(next);
        }}
      />

      {reporting && (
        <ReportDialog
          target={{
            kind: 'comment',
            id: reporting.id,
            label: reporting.content.slice(0, 80),
          }}
          onClose={() => {
            setReporting(null);
          }}
        />
      )}
    </section>
  );
}
