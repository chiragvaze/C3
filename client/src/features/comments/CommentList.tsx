import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as commentApi from './comment.api';
import { CommentForm } from './CommentForm';
import { CommentThread } from './CommentThread';
import { ReportDialog } from '../engagement/ReportDialog';
import { useAuth } from '../auth/useAuth';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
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
    <section className="space-y-4" aria-labelledby="discussion-heading">
      <h2 id="discussion-heading" className="text-lg font-semibold text-slate-900">
        Discussion
        {state.status === 'ready' && (
          <span className="ml-2 text-sm font-normal text-slate-500">({state.totalComments})</span>
        )}
      </h2>

      {isAuthenticated ? (
        <CommentForm placeholder="Add a comment" submitLabel="Post comment" onSubmit={handlePost} />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <Link to="/login" className="font-medium underline hover:text-slate-900">
            Sign in
          </Link>{' '}
          to join the discussion.
        </div>
      )}

      {signInPrompt && (
        <Alert tone="info">
          <Link to="/login" className="font-medium underline">
            Sign in
          </Link>{' '}
          to like, reply to or report a comment.
        </Alert>
      )}

      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <p className="text-sm text-slate-500" role="status">
          Loading the discussion…
        </p>
      )}

      {state.status === 'error' && <Alert tone="error">{state.message}</Alert>}

      {state.status === 'ready' && state.threads.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
          No comments yet. Be the first to say something.
        </div>
      )}

      {state.status === 'ready' && state.threads.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 px-4">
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

      {totalPages > 1 && (
        <nav aria-label="Comment pages" className="flex items-center justify-between text-sm">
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
