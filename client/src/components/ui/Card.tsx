import type { HTMLAttributes } from 'react';

/**
 * A surface. One radius, one border, one shadow per variant — used everywhere
 * a block of content needs separating from the canvas (docs/UI-UX.md §1).
 *
 * - `default`: the solid surface almost everything sits on.
 * - `elevated`: a raised panel — dashboards, side rails.
 * - `glass`: translucent, for content floating over imagery or the backdrop.
 *   Use sparingly; most content belongs on a solid surface.
 * - `outline`: border only, for quiet grouping inside another surface.
 */
export type CardVariant = 'default' | 'elevated' | 'glass' | 'outline';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  /** Adds a hover treatment for cards that are themselves a link target. */
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const VARIANTS: Record<CardVariant, string> = {
  default: 'border border-line bg-surface shadow-card',
  elevated: 'border border-line bg-elevated shadow-raised',
  glass: 'glass border',
  outline: 'border border-line',
};

const PADDING = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6 sm:p-7',
} as const;

export function Card({
  variant = 'default',
  interactive = false,
  padding = 'md',
  className = '',
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={[
        'rounded-xl',
        VARIANTS[variant],
        interactive
          ? 'transition-[transform,border-color,box-shadow] duration-200 ease-out-quint hover:-translate-y-0.5 hover:border-line-strong hover:shadow-raised'
          : '',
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
