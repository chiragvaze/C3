import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as commentApi from './comment.api';
import * as engagementApi from '../engagement/engagement.api';
import { CommentForm } from './CommentForm';
import { ApiRequestError } from '../../services/apiClient';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import { Icon } from '../../components/ui/Icon';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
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

const ACTION_CLASS =
  'inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-subtle hover:text-ink disabled:opacity-60';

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
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [likePending, setLikePending] = useState(false);
  const [likeCount, setLikeCount] = useState(comment.likeCount);
  const [liked, setLiked] = useState(comment.viewerHasLiked ?? false);

  if (comment.deleted) {
    return (
      <li className={`py-3.5 ${isReply ? 'ml-4 border-l border-line pl-4 sm:ml-6' : ''}`}>
        <p className="flex items-center gap-1.5 text-sm text-faint italic">
          <Icon name="trash" className="h-3.5 w-3.5" />
          Comment removed
        </p>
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
    setDeleteError(null);
    try {
      await commentApi.deleteComment(comment.id);
      setConfirmingDelete(false);
      onChanged();
    } catch (error) {
      setDeleteError(
        error instanceof ApiRequestError ? error.message : 'Could not remove that comment.',
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <li className={`py-3.5 ${isReply ? 'ml-4 border-l border-line pl-4 sm:ml-6' : ''}`}>
      <div className="flex gap-3">
        {comment.author && (
          <Avatar
            name={comment.author.fullName}
            src={comment.author.profilePhoto ?? null}
            size="sm"
            className="mt-0.5"
          />
        )}

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {comment.author ? (
              <Link
                to={`/u/${encodeURIComponent(comment.author.username)}`}
                className="font-medium text-ink transition-colors hover:text-accent"
              >
                {comment.author.fullName}
              </Link>
            ) : (
              <span className="font-medium text-ink">Former member</span>
            )}
            {comment.author?.isFormerMember && <Badge tone="neutral">Former member</Badge>}
            <span aria-hidden="true" className="text-line-strong">
              ·
            </span>
            <time dateTime={comment.createdAt}>
              {new Date(comment.createdAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </time>
            {comment.edited && <span className="text-faint italic">Edited</span>}
          </div>

          {editing ? (
            <CommentForm
              placeholder="Edit your comment"
              submitLabel="Save changes"
              initialValue={comment.content}
              autoFocus
              onSubmit={handleEdit}
              onCancel={() => {
                setEditing(false);
              }}
            />
          ) : (
            <p className="text-sm leading-relaxed whitespace-pre-line text-ink">
              {comment.content}
            </p>
          )}

          {!editing && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                aria-pressed={comment.viewerHasLiked === null ? undefined : liked}
                aria-label={liked ? 'Unlike this comment' : 'Like this comment'}
                disabled={likePending}
                onClick={() => void handleLike()}
                className={`${ACTION_CLASS} ${liked ? 'text-accent hover:text-accent' : ''}`}
              >
                <Icon
                  name="heart"
                  className="h-3.5 w-3.5"
                  {...(liked ? { fill: 'currentColor' } : {})}
                />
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
                  className={ACTION_CLASS}
                >
                  <Icon name="comment" className="h-3.5 w-3.5" />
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
                    className={ACTION_CLASS}
                  >
                    <Icon name="edit" className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmingDelete(true);
                    }}
                    className={`${ACTION_CLASS} hover:text-danger`}
                  >
                    <Icon name="trash" className="h-3.5 w-3.5" />
                    Delete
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
                  className={ACTION_CLASS}
                >
                  <Icon name="flag" className="h-3.5 w-3.5" />
                  Report
                </button>
              )}
            </div>
          )}

          {replying && (
            <CommentForm
              placeholder="Write a reply"
              submitLabel="Post reply"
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
        </div>
      </div>

      {confirmingDelete && (
        <ConfirmDialog
          title="Delete this comment?"
          description="Your comment will be replaced with “Comment removed”."
          detail={
            <p>
              Replies to it stay in the thread, so the conversation keeps its shape. This cannot be
              undone.
            </p>
          }
          confirmLabel="Delete comment"
          tone="danger"
          pending={deleting}
          error={deleteError}
          onConfirm={() => void handleDelete()}
          onCancel={() => {
            setConfirmingDelete(false);
          }}
        />
      )}
    </li>
  );
}
