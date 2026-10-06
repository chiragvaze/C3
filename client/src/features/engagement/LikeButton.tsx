import { useEffect, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';
import { EngagementToggle } from './EngagementToggle';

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
  /** Presentation only — see `EngagementToggle`. */
  variant?: 'pill' | 'rail';
}

export function LikeButton({
  articleId,
  likeCount,
  liked,
  onRequireSignIn,
  onError,
  variant = 'pill',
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
    <EngagementToggle
      active={active}
      pressed={liked}
      pending={pending}
      icon="heart"
      fillWhenActive
      label={active ? 'Liked' : 'Like'}
      ariaLabel={active ? 'Unlike this article' : 'Like this article'}
      count={count}
      variant={variant}
      onClick={() => void handleClick()}
    />
  );
}
