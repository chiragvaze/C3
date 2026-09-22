import type { HTMLAttributes } from 'react';

/**
 * A surface. One radius, one border, one shadow — used everywhere a block of
 * content needs separating from the canvas (docs/UI-UX.md §1).
 */
interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Adds a hover treatment for cards that are themselves a link target. */
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6 sm:p-7',
} as const;

export function Card({
  interactive = false,
  padding = 'md',
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={[
        'rounded-xl border border-line bg-surface shadow-card',
        interactive ? 'transition-colors hover:border-line-strong hover:bg-subtle/60' : '',
        PADDING[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}
