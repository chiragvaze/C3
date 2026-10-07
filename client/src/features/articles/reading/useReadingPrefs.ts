import { useCallback, useEffect, useState } from 'react';

/**
 * The reader's own presentation choices on an article page: text size and
 * reading mode.
 *
 * Text size is remembered on this device (it is a display preference, like
 * the theme, and nothing the server needs to know). Reading mode is not
 * remembered — it is something a reader steps into for one article — and is
 * always switched off again when the page unmounts, so it can never leak into
 * the rest of the product.
 */

const STORAGE_KEY = 'c3.reading.scale';

/** A− · A · A+ · A++ — the body's font size multiplier. */
export const TEXT_SCALES = [0.92, 1, 1.1, 1.2] as const;
const DEFAULT_STEP = 1;

function readStoredStep(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const step = raw === null ? DEFAULT_STEP : Number(raw);
    return Number.isInteger(step) && step >= 0 && step < TEXT_SCALES.length ? step : DEFAULT_STEP;
  } catch {
    return DEFAULT_STEP;
  }
}

export interface ReadingPrefs {
  step: number;
  scale: number;
  canDecrease: boolean;
  canIncrease: boolean;
  decrease: () => void;
  increase: () => void;
  reset: () => void;
  readingMode: boolean;
  setReadingMode: (on: boolean) => void;
}

export function useReadingPrefs(): ReadingPrefs {
  const [step, setStep] = useState(readStoredStep);
  const [readingMode, setReadingMode] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(step));
    } catch {
      // Private mode or a full quota: the choice simply is not remembered.
    }
  }, [step]);

  // Reading mode is a document-level switch (see `html[data-reading-mode]` in
  // index.css) so the shell's header, footer and tab bar can step aside
  // without the article page reaching into the layout's components.
  useEffect(() => {
    const root = document.documentElement;
    if (readingMode) root.dataset['readingMode'] = '';
    else delete root.dataset['readingMode'];
    return () => {
      delete root.dataset['readingMode'];
    };
  }, [readingMode]);

  const decrease = useCallback(() => {
    setStep((current) => Math.max(0, current - 1));
  }, []);
  const increase = useCallback(() => {
    setStep((current) => Math.min(TEXT_SCALES.length - 1, current + 1));
  }, []);
  const reset = useCallback(() => {
    setStep(DEFAULT_STEP);
  }, []);

  return {
    step,
    scale: TEXT_SCALES[step] ?? 1,
    canDecrease: step > 0,
    canIncrease: step < TEXT_SCALES.length - 1,
    decrease,
    increase,
    reset,
    readingMode,
    setReadingMode,
  };
}
