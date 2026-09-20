import { useEffect, useId, useRef, useState } from 'react';
import { Alert } from '../../components/ui/Alert';

/**
 * Request removal of a published article (docs/PRD.md §27).
 *
 * The author cannot delete a published article directly — this files a
 * request for an administrator to decide on.
 */

const REASON_MAX_LENGTH = 500;

interface RemovalRequestDialogProps {
  title: string;
  submitting: boolean;
  error: string | null;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
}

export function RemovalRequestDialog({
  title,
  submitting,
  error,
  onSubmit,
  onCancel,
}: RemovalRequestDialogProps) {
  const fieldId = useId();
  const headingId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    textareaRef.current?.focus();

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel();
    }

    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
    };
  }, [onCancel]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError('Explain why this article should be removed.');
      return;
    }

    setLocalError(null);
    onSubmit(trimmed);
  }

  const message = localError ?? error;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
      >
        <h2 id={headingId} className="text-lg font-semibold text-slate-900">
          Request removal
        </h2>
        <p className="mt-1 truncate text-sm text-slate-600">{title}</p>
        <p className="mt-2 text-sm text-slate-600">
          An administrator will review this request. The article stays published until they decide.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1">
            <label htmlFor={fieldId} className="block text-sm font-medium text-slate-700">
              Reason
            </label>
            <textarea
              ref={textareaRef}
              id={fieldId}
              required
              rows={4}
              maxLength={REASON_MAX_LENGTH}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setLocalError(null);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            <p className="text-xs text-slate-500">
              {reason.length}/{REASON_MAX_LENGTH}
            </p>
          </div>

          {message && <Alert tone="error">{message}</Alert>}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? 'Submitting…' : 'Submit request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
