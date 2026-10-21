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
  /** "Category · 6 min read" — shown under the title on wider screens. */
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
      className={`fixed inset-x-0 top-0 z-[46] h-16 border-b border-line bg-canvas transition-[transform,opacity] duration-300 ease-out-quint ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-full opacity-0'
      }`}
    >
      <div className="relative mx-auto flex h-full max-w-6xl items-center gap-1.5 px-2 sm:gap-3 sm:px-5">
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-ink pointer-fine:h-9 pointer-fine:w-9 pointer-fine:rounded-lg"
        >
          <Icon name="arrowLeft" className="h-4.5 w-4.5" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[1.0625rem] leading-tight font-medium text-ink">
            {title}
          </p>
          <p className="hidden truncate font-mono text-[0.6875rem] text-faint sm:block">{meta}</p>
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
      </div>

      {/* The bar's own progress line, drawn over its bottom rule. */}
      <span aria-hidden="true" className="absolute inset-x-0 -bottom-px h-0.5">
        <span
          className="block h-full origin-left bg-warm transition-transform duration-200 ease-out"
          style={{ transform: `scaleX(${String(percent / 100)})` }}
        />
      </span>
    </div>
  );
}
