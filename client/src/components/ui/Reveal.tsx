import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { prefersReducedMotion } from '../../hooks/motion';

/**
 * Fades and lifts its content in the first time it scrolls into view.
 *
 * Content is fully visible until this effect runs and decides to hide it, so
 * a reader without IntersectionObserver (or with reduced motion requested)
 * simply sees the page — the animation is never load-bearing. Only `opacity`
 * and `transform` change (see `[data-reveal]` in index.css).
 */
interface RevealProps {
  children: ReactNode;
  /** Stagger offset in ms, for sibling items revealed together. */
  delay?: number;
  className?: string;
  as?: 'div' | 'section' | 'li';
  /**
   * The entrance, by role: `up` (default) for ordinary sections, `scale` for
   * featured content, `blur` for hero-level copy, `left` for editorial
   * sections that read across. All are opacity + transform (+ a short blur).
   */
  variant?: 'up' | 'scale' | 'blur' | 'left';
}

export function Reveal({
  children,
  delay = 0,
  className,
  as: Tag = 'div',
  variant = 'up',
}: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) return;

    element.dataset['reveal'] = 'pending';

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          element.dataset['reveal'] = 'shown';
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.04 },
    );

    observer.observe(element);
    return () => {
      observer.disconnect();
      delete element.dataset['reveal'];
    };
  }, []);

  const style = delay ? ({ '--reveal-delay': `${String(delay)}ms` } as CSSProperties) : undefined;

  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        ref.current = node;
      }}
      className={className}
      style={style}
      data-reveal-variant={variant === 'up' ? undefined : variant}
    >
      {children}
    </Tag>
  );
}
