import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CommandPaletteContext } from './CommandPaletteContext';

/**
 * Owns the palette's open state and its keyboard shortcuts.
 *
 * - ⌘K / Ctrl+K toggles it from anywhere, including inside a form field.
 * - `/` opens it when the reader is not typing somewhere else.
 *
 * The palette's code is split into its own chunk and only fetched the first
 * time it opens, so the shortcut costs nothing on a page load.
 */

const CommandPalette = lazy(() =>
  import('./CommandPalette').then((module) => ({ default: module.CommandPalette })),
);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
        return;
      }

      if (
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTypingTarget(event.target)
      ) {
        event.preventDefault();
        setOpen(true);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  const api = useMemo(
    () => ({
      open: () => {
        setOpen(true);
      },
    }),
    [],
  );

  return (
    <CommandPaletteContext.Provider value={api}>
      {children}
      {open && (
        <Suspense fallback={null}>
          <CommandPalette onClose={close} />
        </Suspense>
      )}
    </CommandPaletteContext.Provider>
  );
}
