import { useEffect, useState, type RefObject } from 'react';

/**
 * How far through the article the reader is, and whether they are "in" it.
 *
 * Progress is measured against the article element itself, not the page, so
 * it reaches 100% at the end of the text rather than the end of the comments.
 * One passive scroll listener, at most one measurement per frame, and state
 * changes only when the whole-percent value or the `engaged` flag flips — the
 * page re-renders at most a hundred times over a full read, never per frame.
 *
 * `engaged` is true once the article's own header has scrolled away and the
 * reader is still inside the text: the moment compact reading controls are
 * worth showing.
 */
export interface ReadingProgressState {
  /** 0–100, whole numbers. */
  percent: number;
  engaged: boolean;
}

export function useReadingProgress(
  article: RefObject<HTMLElement | null>,
  header: RefObject<HTMLElement | null>,
): ReadingProgressState {
  const [state, setState] = useState<ReadingProgressState>({ percent: 0, engaged: false });

  useEffect(() => {
    let frame = 0;

    function measure() {
      frame = 0;
      const element = article.current;
      if (!element) return;

      const rect = element.getBoundingClientRect();
      const travel = rect.height - window.innerHeight * 0.6;
      const ratio = travel <= 0 ? 1 : Math.min(1, Math.max(0, -rect.top / travel));
      const percent = Math.round(ratio * 100);

      const headerBottom = header.current?.getBoundingClientRect().bottom ?? rect.top;
      const engaged = headerBottom < 64 && rect.bottom > 96;

      setState((current) =>
        current.percent === percent && current.engaged === engaged ? current : { percent, engaged },
      );
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }

    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [article, header]);

  return state;
}
