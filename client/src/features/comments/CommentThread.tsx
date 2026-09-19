import { CommentItem } from './CommentItem';
import type { Comment, CommentThread as CommentThreadModel } from './comment.types';

/**
 * A top-level comment and its replies.
 *
 * Threads are two levels deep: replies never carry replies of their own, so
 * this renders a list rather than recursing (Phase 8 decision A2).
 */

interface CommentThreadProps {
  thread: CommentThreadModel;
  onRequireSignIn: () => void;
  onReply: (parentCommentId: string, content: string) => Promise<void>;
  onChanged: () => void;
  onReport: (comment: Comment) => void;
  onError: (message: string) => void;
}

export function CommentThread({
  thread,
  onRequireSignIn,
  onReply,
  onChanged,
  onReport,
  onError,
}: CommentThreadProps) {
  return (
    <li className="border-b border-slate-200 last:border-b-0">
      <ul className="divide-y divide-slate-100">
        <CommentItem
          comment={thread}
          isReply={false}
          canReply
          onRequireSignIn={onRequireSignIn}
          onReply={onReply}
          onChanged={onChanged}
          onReport={onReport}
          onError={onError}
        />

        {thread.replies.map((reply) => (
          <CommentItem
            key={reply.id}
            comment={reply}
            isReply
            // Replying to a reply joins this same thread, so the action stays
            // available and the server re-parents it.
            canReply
            onRequireSignIn={onRequireSignIn}
            onReply={onReply}
            onChanged={onChanged}
            onReport={onReport}
            onError={onError}
          />
        ))}
      </ul>
    </li>
  );
}
