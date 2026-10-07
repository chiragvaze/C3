import { createPortal } from 'react-dom';
import { Icon } from '../../../components/ui/Icon';
import { hasFinePointer } from '../../../hooks/motion';
import type { LiveSelection } from './useQuoteShare';

/**
 * The floating "Share quote" action over a passage the reader has selected
 * with a mouse or a finger. It appears only while there is a selection in the
 * article body.
 *
 * This is the pointer shortcut. The same action is always reachable from the
 * keyboard as "Share a quote" in the article's Share menu (see
 * `useQuoteShare`), so this floating control is deliberately kept out of the
 * tab order rather than dropped at the end of the page where focus could
 * never sensibly reach it.
 */
interface QuoteShareProps {
  selection: LiveSelection | null;
  onShare: () => void;
}

export function QuoteShare({ selection, onShare }: QuoteShareProps) {
  if (!selection) return null;
  if (selection.rect.bottom < 0 || selection.rect.top > window.innerHeight) return null;

  // Above the selection on a desktop; below it on touch, where the system's
  // own selection menu occupies the space above.
  const below = !hasFinePointer();
  const centre = selection.rect.left + selection.rect.width / 2;
  const left = Math.min(Math.max(centre, 72), window.innerWidth - 72);
  const top = below ? selection.rect.bottom + 12 : selection.rect.top - 12;

  return createPortal(
    <div
      className={`animate-pop fixed z-[55] -translate-x-1/2 ${below ? '' : '-translate-y-full'}`}
      style={{ top, left }}
    >
      <button
        type="button"
        tabIndex={-1}
        // Keep the selection: a press on a button would otherwise clear it.
        onPointerDown={(event) => {
          event.preventDefault();
        }}
        onMouseDown={(event) => {
          event.preventDefault();
        }}
        onClick={onShare}
        className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-ink px-3.5 text-xs font-medium text-canvas shadow-pop transition-transform duration-150 hover:scale-[1.03] active:scale-95 pointer-coarse:h-11 pointer-coarse:px-4"
      >
        <Icon name="quote" className="h-3.5 w-3.5" />
        Share quote
      </button>
    </div>,
    document.body,
  );
}
