import { useEffect, useRef, type RefObject } from 'react';

/**
 * A thin progress bar along the top of the viewport while reading.
 *
 * Progress is measured against the article element itself, not the page, so
 * the bar fills exactly when the reader reaches the end of the text rather
 * than the end of the comments. Updated through a CSS transform on a single
 * element, at most once per animation frame.
 */
export function ReadingProgress({ target }: { target: RefObject<HTMLElement | null> }) {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;

    function update() {
      frame = 0;
      const article = target.current;
      const bar = barRef.current;
      if (!article || !bar) return;

      const rect = article.getBoundingClientRect();
      const travel = rect.height - window.innerHeight * 0.6;
      const progress = travel <= 0 ? 1 : Math.min(1, Math.max(0, -rect.top / travel));
      bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [target]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-[45] h-0.5">
      <div
        ref={barRef}
        className="h-full origin-left bg-linear-to-r from-accent via-brand to-signal"
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  );
}
