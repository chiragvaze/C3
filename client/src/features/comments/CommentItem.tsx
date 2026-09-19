import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as commentApi from './comment.api';
import * as engagementApi from '../engagement/engagement.api';
import { CommentForm } from './CommentForm';
import { ApiRequestError } from '../../services/apiClient';
import { StatusPill } from '../../components/ui/StatusPill';
import type { Comment } from './comment.types';

/**
 * One comment (docs/UI-UX.md §11).
 *
 * Like / Reply / Edit / Delete / Report, with edit and delete offered only to
 * the author — and re-checked on the server regardless.
 *
 * A removed comment renders as "Comment removed": the tombstone keeps the
 * thread's shape without republishing what was withdrawn.
 *
 * `content` is placed as a text child, never as HTML, so a comment cannot
 * inject markup.
 */

interface CommentItemProps {
  comment: Comment;
  isReply: boolean;
  canReply: boolean;
  onRequireSignIn: () => void;
  onReply: (parentCommentId: string, content: string) => Promise<void>;
  onChanged: () => void;
  onReport: (comment: Comment) => void;
  onError: (message: string) => void;
}

export function CommentItem({
  comment,
  isReply,
  canReply,
  onRequireSignIn,
  onReply,
  onChanged,
  onReport,
  onError,
}: CommentItemProps) {
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [likePending, setLikePending] = useState(false);
  const [likeCount, setLikeCount] = useState(comment.likeCount);
  const [liked, setLiked] = useState(comment.viewerHasLiked ?? false);

  if (comment.deleted) {
    return (
      <li className={`py-3 ${isReply ? 'pl-6' : ''}`}>
        <p className="text-sm italic text-slate-400">Comment removed</p>
      </li>
    );
  }

  async function handleLike() {
    if (comment.viewerHasLiked === null) {
      onRequireSignIn();
      return;
    }

    setLikePending(true);
    try {
      const result = await engagementApi.toggleCommentLike(comment.id);
      setLiked(result.active);
      setLikeCount(result.count);
    } catch (error) {
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your like.');
    } finally {
      setLikePending(false);
    }
  }

  async function handleEdit(content: string) {
    try {
      await commentApi.updateComment(comment.id, content);
      setEditing(false);
      onChanged();
    } catch (error) {
      throw new Error(
        error instanceof ApiRequestError ? error.message : 'Could not save that edit.',
      );
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await commentApi.deleteComment(comment.id);
      onChanged();
    } catch (error) {
      onError(error instanceof ApiRequestError ? error.message : 'Could not remove that comment.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <li className={`space-y-2 py-3 ${isReply ? 'pl-6' : ''}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        {comment.author && (
          <Link
            to={`/u/${encodeURIComponent(comment.author.username)}`}
            className="font-medium text-slate-700 hover:text-slate-900"
          >
            {comment.author.fullName}
          </Link>
        )}
        {comment.author?.isFormerMember && <StatusPill tone="neutral">Former member</StatusPill>}
        <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
        {comment.edited && <span className="italic">Edited</span>}
      </div>

      {editing ? (
        <CommentForm
          placeholder="Edit your comment"
          submitLabel="Save"
          initialValue={comment.content}
          autoFocus
          onSubmit={handleEdit}
          onCancel={() => {
            setEditing(false);
          }}
        />
      ) : (
        <p className="whitespace-pre-line text-sm text-slate-800">{comment.content}</p>
      )}

      {!editing && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            aria-pressed={comment.viewerHasLiked === null ? undefined : liked}
            disabled={likePending}
            onClick={() => void handleLike()}
            className={`inline-flex items-center gap-1 font-medium disabled:opacity-60 ${
              liked ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span aria-hidden="true">{liked ? '♥' : '♡'}</span>
            <span className="tabular-nums">{likeCount}</span>
          </button>

          {canReply && (
            <button
              type="button"
              onClick={() => {
                if (comment.viewerHasLiked === null) {
                  onRequireSignIn();
                  return;
                }
                setReplying((current) => !current);
              }}
              className="font-medium text-slate-500 hover:text-slate-800"
            >
              Reply
            </button>
          )}

          {comment.viewerIsAuthor && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditing(true);
                }}
                className="font-medium text-slate-500 hover:text-slate-800"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="font-medium text-slate-500 hover:text-slate-800 disabled:opacity-60"
              >
                {deleting ? 'Removing…' : 'Delete'}
              </button>
            </>
          )}

          {!comment.viewerIsAuthor && (
            <button
              type="button"
              onClick={() => {
                if (comment.viewerHasLiked === null) {
                  onRequireSignIn();
                  return;
                }
                onReport(comment);
              }}
              className="font-medium text-slate-500 hover:text-slate-800"
            >
              Report
            </button>
          )}
        </div>
      )}

      {replying && (
        <CommentForm
          placeholder="Write a reply"
          submitLabel="Reply"
          autoFocus
          onSubmit={async (content) => {
            await onReply(comment.id, content);
            setReplying(false);
          }}
          onCancel={() => {
            setReplying(false);
          }}
        />
      )}
    </li>
  );
}
