import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../../components/ui/Icon';
import { ReadingControls } from './ReadingControls';
import type { ReadingPrefs } from './useReadingPrefs';

/**
 * The compact reading bar.
 *
 * Invisible while the article's own header is on screen — the page carries
 * its full controls there. Once the reader is into the text it slides in
 * where the site header was (the header steps aside, see
 * `html[data-reading-bar]` in index.css) with only what reading needs:
 * the way back, the title, how far through they are, text size and reading
 * mode. In reading mode it stays, because it holds the way out.
 *
 * While hidden it is `inert`, so none of its controls are in the tab order.
 */
interface ReadingBarProps {
  title: string;
  /** "C3 / CATEGORY / 06 MIN" — technical metadata, shown on wide screens. */
  meta: string;
  percent: number;
  visible: boolean;
  prefs: ReadingPrefs;
}

export function ReadingBar({ title, meta, percent, visible, prefs }: ReadingBarProps) {
  const navigate = useNavigate();

  useEffect(() => {
    const root = document.documentElement;
    if (visible) root.dataset['readingBar'] = '';
    else delete root.dataset['readingBar'];
    return () => {
      delete root.dataset['readingBar'];
    };
  }, [visible]);

  function goBack() {
    // React Router records the history index; 0 means this article was the
    // first page of the visit, so "back" would leave Core Coding Club entirely.
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (index > 0) void navigate(-1);
    else void navigate('/articles');
  }

  return (
    <div
      inert={!visible}
      className={`fixed inset-x-0 top-0 z-[46] px-2 pt-2 transition-[transform,opacity] duration-300 ease-out-quint sm:px-4 ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-[130%] opacity-0'
      }`}
    >
      <div className="glass relative mx-auto flex h-13 max-w-6xl items-center gap-1.5 rounded-2xl border px-1.5 sm:gap-3 sm:px-2.5">
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-ink pointer-fine:h-9 pointer-fine:w-9 pointer-fine:rounded-lg"
        >
          <Icon name="arrowLeft" className="h-4.5 w-4.5" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm leading-tight font-semibold tracking-tight text-ink">
            {title}
          </p>
          <p className="hidden truncate font-mono text-[0.625rem] tracking-[0.14em] text-faint uppercase sm:block">
            {meta}
          </p>
        </div>

        <p
          className="shrink-0 font-mono text-xs font-medium text-muted tabular-nums"
          aria-label={`${String(percent)}% read`}
        >
          {percent}
          <span className="text-faint">%</span>
        </p>

        <span aria-hidden="true" className="h-5 w-px shrink-0 bg-line" />

        <div className="shrink-0 max-md:hidden">
          <ReadingControls prefs={prefs} layout="inline" />
        </div>
        <div className="shrink-0 md:hidden">
          <ReadingControls prefs={prefs} layout="menu" />
        </div>

        {/* The bar's own progress line, along its bottom edge. */}
        <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-px bg-line">
          <span
            className="block h-full origin-left bg-linear-to-r from-accent via-brand to-signal transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${String(percent / 100)})` }}
          />
        </span>
      </div>
    </div>
  );
}
