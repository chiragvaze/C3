import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; at: number }
  | { status: 'error'; message: string };

const AUTOSAVE_DELAY_MS = 1500;

/**
 * Debounced autosave (docs/PRD.md §16).
 *
 * Saves settle after a pause in typing rather than on every keystroke, and a
 * save requested while one is in flight is queued so the last edit always
 * wins. The reported state drives the `Saving…` / `Saved` indicator required
 * by docs/UI-UX.md §7.
 */
export function useAutosave(save: (signal: AbortSignal) => Promise<void>) {
  const [state, setState] = useState<SaveState>({ status: 'idle' });

  const saveRef = useRef(save);
  saveRef.current = save;

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const pendingRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      controllerRef.current?.abort();
    };
  }, []);

  const runSave = useCallback(async (): Promise<void> => {
    if (inFlightRef.current) {
      // Remember that more changes arrived while this save was running.
      pendingRef.current = true;
      return;
    }

    inFlightRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;

    if (mountedRef.current) setState({ status: 'saving' });

    try {
      await saveRef.current(controller.signal);
      if (mountedRef.current) setState({ status: 'saved', at: Date.now() });
    } catch (error) {
      if (!controller.signal.aborted && mountedRef.current) {
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : 'Could not save your draft.',
        });
      }
    } finally {
      inFlightRef.current = false;
      if (pendingRef.current) {
        pendingRef.current = false;
        void runSave();
      }
    }
  }, []);

  /** Queue a debounced save. */
  const schedule = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void runSave();
    }, AUTOSAVE_DELAY_MS);
  }, [runSave]);

  /** Save immediately, cancelling any pending debounce. */
  const saveNow = useCallback(async (): Promise<void> => {
    if (timerRef.current) clearTimeout(timerRef.current);
    await runSave();
  }, [runSave]);

  return { state, schedule, saveNow };
}

/** Human-readable save status for the editor header. */
export function describeSaveState(state: SaveState, now: number): string {
  switch (state.status) {
    case 'saving':
      return 'Saving…';
    case 'saved': {
      const seconds = Math.max(0, Math.round((now - state.at) / 1000));
      if (seconds < 3) return 'Saved';
      if (seconds < 60) return `Saved ${String(seconds)} seconds ago`;
      const minutes = Math.round(seconds / 60);
      return `Saved ${String(minutes)} minute${minutes === 1 ? '' : 's'} ago`;
    }
    case 'error':
      return state.message;
    default:
      return '';
  }
}
