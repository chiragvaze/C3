import { useEffect, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';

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
  onChange?: (active: boolean) => void;
}

export function BookmarkButton({
  articleId,
  bookmarked,
  onRequireSignIn,
  onError,
  onChange,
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
    <button
      type="button"
      aria-pressed={bookmarked === null ? undefined : active}
      aria-label={active ? 'Remove from saved articles' : 'Save this article'}
      disabled={pending}
      onClick={() => void handleClick()}
      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${
        active
          ? 'border-slate-900 bg-slate-900 text-white'
          : 'border-slate-300 text-slate-700 hover:bg-slate-50'
      }`}
    >
      <span aria-hidden="true">{active ? '★' : '☆'}</span>
      <span>{active ? 'Saved' : 'Save'}</span>
    </button>
  );
}
