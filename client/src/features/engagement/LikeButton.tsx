import { useEffect, useRef, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';
import { EngagementToggle } from './EngagementToggle';

/**
 * Like / unlike an article (docs/PRD.md §23.1, docs/UI-UX.md §6).
 *
 * Optimistic, with the server as the final word: the heart fills the moment
 * it is pressed, the request runs in the background, and the reply's count
 * and state replace the guess. If the request fails the previous state is
 * restored and the error is reported — a refused like never stays on screen.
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
  // A synchronous guard: state updates are batched, a double-tap is not.
  const inFlight = useRef(false);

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
    if (inFlight.current) return;

    const previous = { active, count };
    inFlight.current = true;
    setPending(true);
    setActive(!active);
    setCount(Math.max(0, count + (active ? -1 : 1)));

    try {
      const result = await engagementApi.toggleArticleLike(articleId);
      setActive(result.active);
      setCount(result.count);
    } catch (error) {
      setActive(previous.active);
      setCount(previous.count);
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your like.');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <EngagementToggle
      active={active}
      pressed={liked}
      pending={pending}
      optimistic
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
