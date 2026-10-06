import { Button } from './Button';
import { Icon } from './Icon';

/**
 * A failed load (docs/UI-UX.md §12, docs/ARCHITECTURE.md §15).
 *
 * Shows the server's own message — those are written for readers and never
 * carry stack traces, ids or query detail — plus a way to try again.
 * `details` is an optional, collapsed technical note for the rare case where
 * the reader needs to pass something on (never raw server internals).
 */
interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  details?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  details,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="animate-fade-in flex flex-col items-center gap-4 rounded-xl border border-danger/25 bg-danger-soft px-6 py-12 text-center"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-danger/25 bg-surface text-danger shadow-card">
        <Icon name="alert" className="h-5 w-5" />
      </span>

      <div className="space-y-1.5">
        <p className="font-semibold tracking-tight text-ink">{title}</p>
        <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted">{message}</p>
      </div>

      {onRetry && (
        <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}

      {details && (
        <details className="w-full max-w-sm text-left text-xs text-muted">
          <summary className="cursor-pointer text-center text-faint hover:text-muted">
            Technical details
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-lg border border-line bg-surface p-3 font-mono whitespace-pre-wrap">
            {details}
          </pre>
        </details>
      )}
    </div>
  );
}
