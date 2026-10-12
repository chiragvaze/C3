import { useEffect, useRef, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';
import { useToast } from '../../components/ui/toast/useToast';
import { EngagementToggle } from './EngagementToggle';

/**
 * Save / unsave an article (docs/PRD.md §24).
 *
 * Optimistic with rollback, like `LikeButton`: "Save" becomes "Saved" at
 * once, the server's reply settles it, and a failure restores the previous
 * state and reports the error. A short toast confirms the change, because a
 * bookmark — unlike a like — has a destination the reader may want to find.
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
  variant?: 'pill' | 'rail' | 'icon';
  /** Names the article in the button's label, for a list of many. */
  articleTitle?: string;
  onChange?: (active: boolean) => void;
}

export function BookmarkButton({
  articleId,
  bookmarked,
  onRequireSignIn,
  onError,
  onChange,
  variant = 'pill',
  articleTitle,
}: BookmarkButtonProps) {
  const toast = useToast();
  const [active, setActive] = useState(bookmarked ?? false);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    setActive(bookmarked ?? false);
  }, [bookmarked]);

  async function handleClick() {
    if (bookmarked === null) {
      onRequireSignIn();
      return;
    }
    if (inFlight.current) return;

    const previous = active;
    inFlight.current = true;
    setPending(true);
    setActive(!previous);

    try {
      const result = await engagementApi.toggleBookmark(articleId);
      setActive(result.active);
      onChange?.(result.active);
      if (result.active) {
        toast.show('Added to saved', { description: 'Find it any time under Saved.' });
      } else {
        toast.show('Removed from saved', { tone: 'info' });
      }
    } catch (error) {
      setActive(previous);
      onError(error instanceof ApiRequestError ? error.message : 'Could not update your save.');
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <EngagementToggle
      active={active}
      pressed={bookmarked}
      pending={pending}
      optimistic
      icon="bookmark"
      fillWhenActive
      label={active ? 'Saved' : 'Save'}
      ariaLabel={
        articleTitle
          ? `${active ? 'Remove from saved' : 'Save'}: ${articleTitle}`
          : active
            ? 'Remove from saved articles'
            : 'Save this article'
      }
      variant={variant}
      onClick={() => void handleClick()}
    />
  );
}
