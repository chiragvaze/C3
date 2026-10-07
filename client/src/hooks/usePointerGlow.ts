import { useEffect, type RefObject } from 'react';
import { hasFinePointer, prefersReducedMotion } from './motion';

/**
 * Feeds the pointer's position over an element into two CSS custom
 * properties, `--gx` and `--gy` (percentages), for the `pointer-glow`
 * utility's soft highlight and for tiny parallax offsets (`--px`, `--py`,
 * each −0.5…0.5).
 *
 * Desktop only: on a touch screen, or with reduced motion requested, nothing
 * is attached and the element simply stays still. One listener, at most one
 * write per animation frame, and only while the pointer is over the element.
 */
export function usePointerGlow(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = ref.current;
    if (!element || prefersReducedMotion() || !hasFinePointer()) return;

    let frame = 0;
    let last: PointerEvent | null = null;

    function apply() {
      frame = 0;
      if (!element || !last) return;
      const rect = element.getBoundingClientRect();
      const x = (last.clientX - rect.left) / rect.width;
      const y = (last.clientY - rect.top) / rect.height;
      element.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
      element.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
      element.style.setProperty('--px', (x - 0.5).toFixed(3));
      element.style.setProperty('--py', (y - 0.5).toFixed(3));
    }

    function handleMove(event: PointerEvent) {
      last = event;
      if (!frame) frame = requestAnimationFrame(apply);
    }

    function handleLeave() {
      last = null;
      element?.style.setProperty('--px', '0');
      element?.style.setProperty('--py', '0');
    }

    element.addEventListener('pointermove', handleMove, { passive: true });
    element.addEventListener('pointerleave', handleLeave);
    return () => {
      element.removeEventListener('pointermove', handleMove);
      element.removeEventListener('pointerleave', handleLeave);
      cancelAnimationFrame(frame);
    };
  }, [ref]);
}
