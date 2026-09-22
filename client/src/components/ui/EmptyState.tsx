import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * A deliberate empty state (docs/UI-UX.md §12).
 *
 * Every list gets one written for its own situation — what is missing, and
 * what to do about it — rather than a shared "No data found".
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
  return (
    <div
      className={`flex flex-col items-center rounded-xl border border-dashed border-line-strong bg-surface/50 text-center ${
        size === 'compact' ? 'gap-2 px-4 py-8' : 'gap-3 px-6 py-12'
      }`}
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-subtle text-faint">
        <Icon name={icon} className="h-5 w-5" />
      </span>

      <div className="space-y-1">
        <p className="font-medium text-ink">{title}</p>
        {description && <div className="mx-auto max-w-sm text-sm text-muted">{description}</div>}
      </div>

      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
