import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/**
 * An inline message attached to the thing it is about — a form, a list, a
 * dialog (docs/UI-UX.md §12).
 *
 * Transient confirmation of an action belongs in a toast instead; this is for
 * messages that should stay on screen while the reader deals with them.
 */
export type AlertTone = 'error' | 'success' | 'info' | 'warning';

const TONES: Record<AlertTone, { box: string; icon: IconName; iconClass: string }> = {
  error: {
    box: 'border-danger/30 bg-danger-soft/60 text-ink',
    icon: 'alert',
    iconClass: 'text-danger',
  },
  success: {
    box: 'border-positive/30 bg-positive-soft/60 text-ink',
    icon: 'check',
    iconClass: 'text-positive',
  },
  info: { box: 'border-accent/20 bg-accent-soft text-ink', icon: 'info', iconClass: 'text-accent' },
  warning: {
    box: 'border-warning/30 bg-warning-soft/60 text-ink',
    icon: 'alert',
    iconClass: 'text-warning',
  },
};

interface AlertProps {
  tone: AlertTone;
  title?: string;
  children: ReactNode;
}

export function Alert({ tone, title, children }: AlertProps) {
  const style = TONES[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`animate-fade-in flex gap-2.5 rounded-xl border px-3.5 py-3 text-sm ${style.box}`}
    >
      <Icon name={style.icon} className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconClass}`} />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-medium">{title}</p>}
        <div className={title ? 'text-muted' : ''}>{children}</div>
      </div>
    </div>
  );
}
