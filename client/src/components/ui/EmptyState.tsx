import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * A deliberate empty state (docs/UI-UX.md §12).
 *
 * Every list gets one written for its own situation — what is missing, and
 * what to do about it — rather than a shared "No data found". The glyph sits
 * in a small set of concentric rings: an illustration built from the same
 * lines as the rest of the interface rather than a stock drawing.
 */
interface EmptyStateProps {
  icon?: IconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  /** `compact` for inline regions such as a comment thread. */
  size?: 'compact' | 'default';
}

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  action,
  size = 'default',
}: EmptyStateProps) {
  const compact = size === 'compact';

  return (
    <div
      className={`animate-fade-in relative flex flex-col items-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-surface/60 text-center ${
        compact ? 'gap-2.5 px-4 py-8' : 'gap-4 px-6 py-14'
      }`}
    >
      <div aria-hidden="true" className="relative flex items-center justify-center">
        {!compact && (
          <>
            <span className="absolute h-24 w-24 rounded-full bg-accent-soft blur-2xl" />
            <span className="absolute h-24 w-24 rounded-full border border-line" />
            <span className="absolute h-36 w-36 rounded-full border border-line opacity-60" />
          </>
        )}
        <span
          className={`relative flex items-center justify-center rounded-xl border border-line bg-elevated text-accent shadow-raised ${
            compact ? 'h-10 w-10' : 'h-12 w-12'
          }`}
        >
          <Icon name={icon} className="h-5 w-5" />
        </span>
      </div>

      <div className={`relative space-y-1.5 ${compact ? '' : 'pt-2'}`}>
        <p className="font-semibold tracking-tight text-ink">{title}</p>
        {description && (
          <div className="mx-auto max-w-sm text-sm leading-relaxed text-muted">{description}</div>
        )}
      </div>

      {action && <div className="relative mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
