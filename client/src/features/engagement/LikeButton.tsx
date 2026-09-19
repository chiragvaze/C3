import { useEffect, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';

/**
 * Like / unlike an article (docs/PRD.md §23.1, docs/UI-UX.md §6).
 *
 * The count and the pressed state come from the server's reply, not from an
 * optimistic guess: a refused toggle would otherwise leave the button showing
 * something that never happened.
 *
 * An anonymous reader sees the count and gets a sign-in prompt on click — they
 * never see a raw 401 (docs/USER-FLOWS.md §1).
 */

interface LikeButtonProps {
  articleId: string;
  likeCount: number;
  /** `null` when nobody is signed in. */
  liked: boolean | null;
  onRequireSignIn: () => void;
  onError: (message: string) => void;
}

export function LikeButton({
  articleId,
  likeCount,
  liked,
  onRequireSignIn,
  onError,
}: LikeButtonProps) {
  const [count, setCount] = useState(likeCount);
  const [active, setActive] = useState(liked ?? false);
  const [pending, setPending] = useState(false);

  // Re-seed when the parent reloads the article.
  useEffect(() => {
    setCount(likeCount);
    setActive(liked ?? false);
  }, [likeCount, liked]);

  async function handleClick() {
    if (liked === null) {
      onRequireSignIn();
      return;
    }

    setPending(true);
    try {
      const result = await engagementApi.toggleArticleLike(articleId);
      setActive(result.active);
      setCount(result.count);
    } catch (error) {
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your like.');
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      aria-pressed={liked === null ? undefined : active}
      aria-label={active ? 'Unlike this article' : 'Like this article'}
      disabled={pending}
      onClick={() => void handleClick()}
      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${
        active
          ? 'border-slate-900 bg-slate-900 text-white'
          : 'border-slate-300 text-slate-700 hover:bg-slate-50'
      }`}
    >
      <span aria-hidden="true">{active ? '♥' : '♡'}</span>
      <span>{active ? 'Liked' : 'Like'}</span>
      <span className="tabular-nums">{count}</span>
    </button>
  );
}
