import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * A small status label (docs/UI-UX.md §1 — "clear status indicators").
 *
 * Replaces the Phase 0 `StatusPill`: same idea, semantic tokens, and enough
 * tones that article status, moderation status and editorial state all read
 * from one vocabulary instead of three.
 */
export type BadgeTone = 'neutral' | 'positive' | 'negative' | 'warning' | 'accent' | 'highlight';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-subtle text-muted ring-line',
  positive: 'bg-positive-soft text-positive ring-positive/25',
  negative: 'bg-danger-soft text-danger ring-danger/25',
  warning: 'bg-warning-soft text-warning ring-warning/25',
  accent: 'bg-accent-soft text-accent ring-accent/25',
  highlight: 'bg-highlight-soft text-highlight ring-highlight/25',
};

interface BadgeProps {
  tone?: BadgeTone;
  icon?: IconName;
  /** A small leading dot — for live status rather than a category. */
  dot?: boolean;
  children: ReactNode;
  className?: string;
}

export function Badge({
  tone = 'neutral',
  icon,
  dot = false,
  children,
  className = '',
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs leading-4 font-medium whitespace-nowrap ring-1 ring-inset ${TONES[tone]} ${className}`}
    >
      {dot && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
      {icon && <Icon name={icon} className="h-3 w-3" />}
      {children}
    </span>
  );
}
