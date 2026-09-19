import { useEffect, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';

/**
 * Repost / un-repost an article (docs/PRD.md §23.2).
 *
 * A repost references the original article rather than copying it, so nothing
 * about the article's attribution changes here — only the count and the
 * caller's own state.
 */

interface RepostButtonProps {
  articleId: string;
  repostCount: number;
  /** `null` when nobody is signed in. */
  reposted: boolean | null;
  onRequireSignIn: () => void;
  onError: (message: string) => void;
}

export function RepostButton({
  articleId,
  repostCount,
  reposted,
  onRequireSignIn,
  onError,
}: RepostButtonProps) {
  const [count, setCount] = useState(repostCount);
  const [active, setActive] = useState(reposted ?? false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setCount(repostCount);
    setActive(reposted ?? false);
  }, [repostCount, reposted]);

  async function handleClick() {
    if (reposted === null) {
      onRequireSignIn();
      return;
    }

    setPending(true);
    try {
      const result = await engagementApi.toggleRepost(articleId);
      setActive(result.active);
      setCount(result.count);
    } catch (error) {
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your repost.');
    } finally {
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      aria-pressed={reposted === null ? undefined : active}
      aria-label={active ? 'Remove your repost' : 'Repost this article'}
      disabled={pending}
      onClick={() => void handleClick()}
      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${
        active
          ? 'border-slate-900 bg-slate-900 text-white'
          : 'border-slate-300 text-slate-700 hover:bg-slate-50'
      }`}
    >
      <span aria-hidden="true">⇄</span>
      <span>{active ? 'Reposted' : 'Repost'}</span>
      <span className="tabular-nums">{count}</span>
    </button>
  );
}
