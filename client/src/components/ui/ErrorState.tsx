import { Button } from './Button';
import { Icon } from './Icon';

/**
 * A failed load (docs/UI-UX.md §12, docs/ARCHITECTURE.md §15).
 *
 * Shows the server's own message — those are written for readers and never
 * carry stack traces, ids or query detail — plus a way to try again.
 */
interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-xl border border-danger/25 bg-danger-soft/50 px-6 py-10 text-center"
    >
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger">
        <Icon name="alert" className="h-5 w-5" />
      </span>

      <div className="space-y-1">
        <p className="font-medium text-ink">{title}</p>
        <p className="mx-auto max-w-sm text-sm text-muted">{message}</p>
      </div>

      {onRetry && (
        <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
