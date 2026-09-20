import { useEffect, useState } from 'react';
import * as categoryFollowApi from './categoryFollow.api';
import { ApiRequestError } from '../../services/apiClient';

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
    <button
      type="button"
      aria-pressed={following === null ? undefined : active}
      disabled={pending}
      onClick={() => void handleClick()}
      className={`rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${
        active
          ? 'border-slate-900 bg-slate-900 text-white'
          : 'border-slate-300 text-slate-700 hover:bg-slate-50'
      }`}
    >
      {active ? 'Following' : 'Follow'}
    </button>
  );
}
