import { useEffect, useState } from 'react';

/**
 * Motion helpers shared by the reveal, counter and parallax effects.
 *
 * Every decorative animation checks `prefersReducedMotion()` first, so a
 * reader who asked the OS for less motion gets the final state immediately
 * (docs/UI-UX.md §15).
 */

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** True on a mouse/trackpad device — where hover and parallax make sense. */
export function hasFinePointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
}

/**
 * Whether the page has scrolled past `threshold` pixels.
 *
 * A passive listener that only sets state when the boolean flips, so the
 * header re-renders twice per scroll direction change rather than per frame.
 */
export function useScrolled(threshold = 8): boolean {
  const [scrolled, setScrolled] = useState(
    () => typeof window !== 'undefined' && window.scrollY > threshold,
  );

  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > threshold);
    }

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, [threshold]);

  return scrolled;
}
