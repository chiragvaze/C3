import { useEffect, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';
import { EngagementToggle } from './EngagementToggle';

/**
 * Save / unsave an article (docs/PRD.md §24).
 *
 * Deliberately shows no count. Bookmarks are private: there is no public
 * bookmark total anywhere in the API, and inventing one here would leak how
 * many people saved an article.
 */

interface BookmarkButtonProps {
  articleId: string;
  /** `null` when nobody is signed in. */
  bookmarked: boolean | null;
  onRequireSignIn: () => void;
  onError: (message: string) => void;
  /** Presentation only — see `EngagementToggle`. */
  variant?: 'pill' | 'rail';
  onChange?: (active: boolean) => void;
}

export function BookmarkButton({
  articleId,
  bookmarked,
  onRequireSignIn,
  onError,
  onChange,
  variant = 'pill',
}: BookmarkButtonProps) {
  const [active, setActive] = useState(bookmarked ?? false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setActive(bookmarked ?? false);
  }, [bookmarked]);

  async function handleClick() {
    if (bookmarked === null) {
      onRequireSignIn();
      return;
    }

    setPending(true);
    try {
      const result = await engagementApi.toggleBookmark(articleId);
      setActive(result.active);
      onChange?.(result.active);
    } catch (error) {
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your save.');
    } finally {
      setPending(false);
    }
  }

  return (
    <EngagementToggle
      active={active}
      pressed={bookmarked}
      pending={pending}
      icon="bookmark"
      fillWhenActive
      label={active ? 'Saved' : 'Save'}
      ariaLabel={active ? 'Remove from saved articles' : 'Save this article'}
      variant={variant}
      onClick={() => void handleClick()}
    />
  );
}
