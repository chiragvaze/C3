import { useEffect, useState } from 'react';
import * as categoryFollowApi from './categoryFollow.api';
import { ApiRequestError } from '../../services/apiClient';
import { Button } from '../../components/ui/Button';

/**
 * Follow / unfollow a category (docs/API.md §10, Phase 9 decision BD-1).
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

  useEffect(() => {
    setActive(following ?? false);
  }, [following]);

  async function handleClick() {
    if (following === null) {
      onRequireSignIn();
      return;
    }

    setPending(true);
    try {
      const result = active
        ? await categoryFollowApi.unfollowCategory(categoryId)
        : await categoryFollowApi.followCategory(categoryId);
      setActive(result.following);
      onChange?.(result.following);
    } catch (error) {
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your follow.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Button
      variant={active ? 'primary' : 'secondary'}
      size="sm"
      aria-pressed={following === null ? undefined : active}
      pending={pending}
      icon={active ? 'check' : 'plus'}
      onClick={() => void handleClick()}
    >
      {active ? 'Following' : 'Follow'}
    </Button>
  );
}
