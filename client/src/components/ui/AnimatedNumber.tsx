import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../hooks/motion';

/**
 * A figure that counts up once when it first appears.
 *
 * Screen readers are given the final value only — the animated digits are
 * hidden from them, so nobody hears "3… 47… 112…". With reduced motion, or
 * without IntersectionObserver, the final value renders immediately.
 */
const DURATION_MS = 900;

export function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Decided once: whether this reader gets the count-up at all.
  const [animate] = useState(
    () => typeof IntersectionObserver !== 'undefined' && !prefersReducedMotion(),
  );
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element || !animate) return;

    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();

      // Animation frames pause whenever the page is not painting (a
      // background tab, a minimised window). The count must still land on the
      // real figure, so a timer guarantees the final value regardless.
      settle = setTimeout(() => {
        cancelAnimationFrame(frame);
        setDisplay(value);
      }, DURATION_MS + 60);

      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / DURATION_MS);
        // easeOutQuart: fast start, gentle landing.
        const eased = 1 - Math.pow(1 - progress, 4);
        setDisplay(Math.round(value * eased));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });

    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [value, animate]);

  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true">{(animate ? display : value).toLocaleString()}</span>
      <span className="sr-only">{value.toLocaleString()}</span>
    </span>
  );
}
