/**
 * Motion helpers shared by the reveal and counter effects.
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

/** `smooth` scrolling, unless the reader asked for less motion — JS scrolling ignores the CSS rule. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}
