import { useEffect, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';
import { EngagementToggle } from './EngagementToggle';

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
  /** Presentation only — see `EngagementToggle`. */
  variant?: 'pill' | 'rail';
}

export function RepostButton({
  articleId,
  repostCount,
  reposted,
  onRequireSignIn,
  onError,
  variant = 'pill',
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
    <EngagementToggle
      active={active}
      pressed={reposted}
      pending={pending}
      icon="repost"
      label={active ? 'Reposted' : 'Repost'}
      ariaLabel={active ? 'Remove your repost' : 'Repost this article'}
      count={count}
      variant={variant}
      onClick={() => void handleClick()}
    />
  );
}
