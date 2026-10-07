import { useEffect, useRef, useState } from 'react';
import * as categoryFollowApi from './categoryFollow.api';
import { ApiRequestError } from '../../services/apiClient';
import { Button } from '../../components/ui/Button';

/**
 * Follow / unfollow a category (docs/API.md §10, Phase 9 decision BD-1).
 *
 * Optimistic with rollback: "Follow" becomes "Following" immediately, the
 * server's reply settles the final state, and a failure restores the previous
 * one and reports the error.
 *
 * An anonymous visitor gets a sign-in prompt on click, never a raw 401 —
 * the same pattern as `BookmarkButton` and `LikeButton` (docs/USER-FLOWS.md §1).
 */

interface FollowCategoryButtonProps {
  categoryId: string;
  /** `null` when nobody is signed in. */
  following: boolean | null;
  onRequireSignIn: () => void;
  onError: (message: string) => void;
  onChange?: (following: boolean) => void;
}

export function FollowCategoryButton({
  categoryId,
  following,
  onRequireSignIn,
  onError,
  onChange,
}: FollowCategoryButtonProps) {
  const [active, setActive] = useState(following ?? false);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    setActive(following ?? false);
  }, [following]);

  async function handleClick() {
    if (following === null) {
      onRequireSignIn();
      return;
    }
    if (inFlight.current) return;

    const previous = active;
    inFlight.current = true;
    setPending(true);
    setActive(!previous);

    try {
      const result = previous
        ? await categoryFollowApi.unfollowCategory(categoryId)
        : await categoryFollowApi.followCategory(categoryId);
      setActive(result.following);
      onChange?.(result.following);
    } catch (error) {
      setActive(previous);
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your follow.');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <Button
      variant={active ? 'primary' : 'secondary'}
      size="sm"
      aria-pressed={following === null ? undefined : active}
      aria-busy={pending || undefined}
      icon={active ? 'check' : 'plus'}
      onClick={() => void handleClick()}
    >
      {active ? 'Following' : 'Follow'}
    </Button>
  );
}
