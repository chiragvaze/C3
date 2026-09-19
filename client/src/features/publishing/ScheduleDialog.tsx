import { useEffect, useId, useRef, useState } from 'react';
import { Alert } from '../../components/ui/Alert';

/**
 * Pick a publication date and time (docs/PRD.md §22).
 *
 * `datetime-local` has no timezone, so the value is read as the reader's local
 * wall-clock time and converted to a full ISO instant before it is sent. The
 * local reading is shown back alongside it, so an administrator can see
 * exactly when the article will go live.
 */

interface ScheduleDialogProps {
  title: string;
  /** Current schedule, if any, so rescheduling starts from it. */
  initialValue: string | null;
  submitting: boolean;
  error: string | null;
  maxDays: number;
  onSubmit: (isoInstant: string) => void;
  onCancel: () => void;
}

/** `Date` → the `YYYY-MM-DDTHH:mm` shape the input requires, in local time. */
function toLocalInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export function ScheduleDialog({
  title,
  initialValue,
  submitting,
  error,
  maxDays,
  onSubmit,
  onCancel,
}: ScheduleDialogProps) {
  const fieldId = useId();
  const headingId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [value, setValue] = useState(() =>
    toLocalInputValue(initialValue ? new Date(initialValue) : new Date(Date.now() + 60 * MINUTE)),
  );
  const [localError, setLocalError] = useState<string | null>(null);

  // Move focus into the dialog on open, and close it on Escape.
  useEffect(() => {
    inputRef.current?.focus();

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel();
    }

    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
    };
  }, [onCancel]);

  const parsed = value ? new Date(value) : null;
  const isValidDate = parsed !== null && !Number.isNaN(parsed.getTime());

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (!isValidDate) {
      setLocalError('Enter a valid date and time.');
      return;
    }

    // The same two rules the server enforces, stated here so the reader is not
    // made to wait for a round trip to learn them.
    if (parsed.getTime() <= Date.now()) {
      setLocalError('Choose a time in the future. To publish straight away, use Publish now.');
      return;
    }

    if (parsed.getTime() > Date.now() + maxDays * DAY) {
      setLocalError(`A publication can be scheduled at most ${String(maxDays)} days ahead.`);
      return;
    }

    setLocalError(null);
    onSubmit(parsed.toISOString());
  }

  const message = localError ?? error;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
      >
        <h2 id={headingId} className="text-lg font-semibold text-slate-900">
          Schedule publication
        </h2>
        <p className="mt-1 truncate text-sm text-slate-600">{title}</p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1">
            <label htmlFor={fieldId} className="block text-sm font-medium text-slate-700">
              Publish at
            </label>
            <input
              ref={inputRef}
              id={fieldId}
              type="datetime-local"
              required
              value={value}
              min={toLocalInputValue(new Date(Date.now() + MINUTE))}
              max={toLocalInputValue(new Date(Date.now() + maxDays * DAY))}
              onChange={(event) => {
                setValue(event.target.value);
                setLocalError(null);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
            {isValidDate && (
              <p className="text-xs text-slate-500">
                Goes live {parsed.toLocaleString()} (
                {Intl.DateTimeFormat().resolvedOptions().timeZone}).
              </p>
            )}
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
              {submitting ? 'Scheduling…' : 'Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
