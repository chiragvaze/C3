import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';

/**
 * The product's modal dialog (docs/UI-UX.md §15 — "accessible dialogs").
 *
 * Handles the four things every dialog must get right and no caller should
 * have to re-implement: focus moves in on open and returns to the trigger on
 * close, Tab is trapped inside, Escape closes, and the page behind cannot
 * scroll. Rendered through a portal so a dialog is never clipped by an
 * ancestor's overflow or stacking context.
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

type DialogSize = 'sm' | 'md' | 'lg';

const SIZES: Record<DialogSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-xl',
};

interface DialogProps {
  title: string;
  /** Short line under the title — what this dialog is about. */
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Buttons for the bottom row, in reading order. */
  footer?: ReactNode;
  size?: DialogSize;
}

export function Dialog({
  title,
  description,
  onClose,
  children,
  footer,
  size = 'md',
}: DialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  // A dialog opened from the always-dark admin console is portalled to the
  // body, outside the console, so it carries the console's scheme with it.
  const [inConsole] = useState(() => Boolean(document.activeElement?.closest('[data-console]')));

  useEffect(() => {
    openerRef.current = document.activeElement as HTMLElement | null;

    const panel = panelRef.current;
    // Prefer the first thing the reader has to fill in — a dialog that asks
    // for a reason should not open with focus on its close button. Falls back
    // to the first focusable control, then to the panel itself when the
    // dialog holds only text.
    const field = panel?.querySelector<HTMLElement>('input, textarea, select');
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE);
    (field ?? first ?? panel)?.focus();

    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }

      if (event.key !== 'Tab' || !panelRef.current) return;

      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) return;

      // Wrap at both ends, so focus never escapes to the page behind.
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = overflow;
      openerRef.current?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4 ${
        inConsole ? 'dark text-ink' : ''
      }`}
    >
      {/* The backdrop is a plain click target; Escape and the Cancel button are
          the keyboard routes out, so it needs no role of its own. */}
      <div
        className="animate-fade-in absolute inset-0 bg-black/45 backdrop-blur-[3px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`animate-sheet sm:animate-pop relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-elevated pb-[env(safe-area-inset-bottom)] shadow-pop sm:rounded-2xl sm:pb-0 ${SIZES[size]}`}
      >
        {/* A grabber on phones, where the dialog is a bottom sheet. */}
        <span
          aria-hidden="true"
          className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden"
        />
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-base font-semibold tracking-tight text-ink">
              {title}
            </h2>
            {description && (
              <div id={descriptionId} className="text-sm text-muted">
                {description}
              </div>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            icon="close"
            onClick={onClose}
            aria-label="Close dialog"
            className="pointer-coarse:h-11 pointer-coarse:w-11"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-subtle/40 px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
