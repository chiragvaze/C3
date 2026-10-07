import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../../../components/ui/Icon';
import type { ReadingPrefs } from './useReadingPrefs';

/**
 * Text size (A− · A · A+) and reading mode.
 *
 * `inline` lays the three size steps out as a segmented control — used in
 * the compact reading bar on a wide screen. `menu` folds them behind one
 * "Aa" button, for the article header and for phones, so the controls exist
 * without crowding the page.
 */
interface ReadingControlsProps {
  prefs: ReadingPrefs;
  layout: 'inline' | 'menu';
}

const SEGMENT =
  'flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-md px-1.5 font-mono text-xs font-medium text-muted transition-colors duration-150 hover:bg-subtle hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent pointer-coarse:h-11 pointer-coarse:min-w-11';

/**
 * At the smallest or largest size the step buttons are `aria-disabled`, not
 * `disabled`: a disabled button would drop keyboard focus to the page the
 * moment it reached its limit, and drop out of the tab order after that.
 */
export function TextSizeButtons({ prefs }: { prefs: ReadingPrefs }) {
  return (
    <div role="group" aria-label="Text size" className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={prefs.decrease}
        aria-disabled={!prefs.canDecrease}
        aria-label="Smaller text"
        className={SEGMENT}
      >
        A<span aria-hidden="true">−</span>
      </button>
      <button
        type="button"
        onClick={prefs.reset}
        aria-label="Default text size"
        aria-pressed={prefs.step === 1}
        className={`${SEGMENT} ${prefs.step === 1 ? 'bg-subtle text-ink' : ''}`}
      >
        A
      </button>
      <button
        type="button"
        onClick={prefs.increase}
        aria-disabled={!prefs.canIncrease}
        aria-label="Larger text"
        className={SEGMENT}
      >
        A<span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

export function ReadingModeButton({
  prefs,
  withLabel = false,
}: {
  prefs: ReadingPrefs;
  withLabel?: boolean;
}) {
  return (
    <button
      type="button"
      // Lets the page find whichever copy of this toggle is visible, to hand
      // focus over when reading mode hides the one that was pressed.
      data-reading-toggle
      onClick={() => {
        prefs.setReadingMode(!prefs.readingMode);
      }}
      aria-pressed={prefs.readingMode}
      aria-label={withLabel ? undefined : prefs.readingMode ? 'Exit reading mode' : 'Reading mode'}
      title={prefs.readingMode ? 'Exit reading mode (Esc)' : 'Reading mode'}
      className={`flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors duration-150 pointer-coarse:h-11 ${
        withLabel ? 'px-2.5' : 'min-w-8 px-1.5 pointer-coarse:min-w-11'
      } ${
        prefs.readingMode
          ? 'bg-accent-soft text-accent'
          : 'text-muted hover:bg-subtle hover:text-ink'
      }`}
    >
      <Icon name={prefs.readingMode ? 'minimize' : 'bookOpen'} className="h-4 w-4" />
      {withLabel && (prefs.readingMode ? 'Exit reading mode' : 'Reading mode')}
    </button>
  );
}

export function ReadingControls({ prefs, layout }: ReadingControlsProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;

    function handleKey(event: KeyboardEvent) {
      // Escape closes the panel first (not reading mode), and focus returns
      // to the button that opened it.
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        if (containerRef.current?.contains(document.activeElement)) triggerRef.current?.focus();
      }
    }
    function handlePointer(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('keydown', handleKey, true);
    document.addEventListener('pointerdown', handlePointer);
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('pointerdown', handlePointer);
    };
  }, [open]);

  if (layout === 'inline') {
    return (
      <div className="flex items-center gap-1">
        <TextSizeButtons prefs={prefs} />
        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-line" />
        <ReadingModeButton prefs={prefs} />
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative flex items-center gap-0.5">
      {/* A disclosure, not a menu: the panel holds ordinary buttons and comes
          straight after its trigger in the tab order. */}
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label="Text size"
        onClick={() => {
          setOpen((current) => !current);
        }}
        className={`flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-md px-1.5 text-xs font-semibold transition-colors duration-150 pointer-coarse:h-11 pointer-coarse:min-w-11 ${
          open ? 'bg-subtle text-ink' : 'text-muted hover:bg-subtle hover:text-ink'
        }`}
      >
        <span aria-hidden="true">
          A<span className="text-[0.625rem]">a</span>
        </span>
      </button>
      {open && (
        <div
          id={panelId}
          className="popover animate-pop absolute top-full right-0 z-50 mt-2 rounded-xl border p-1.5"
        >
          <TextSizeButtons prefs={prefs} />
        </div>
      )}
      <ReadingModeButton prefs={prefs} />
    </div>
  );
}
