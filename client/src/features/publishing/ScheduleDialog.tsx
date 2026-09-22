import { useId, useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';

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
  const hintId = useId();

  const [value, setValue] = useState(() =>
    toLocalInputValue(initialValue ? new Date(initialValue) : new Date(Date.now() + 60 * MINUTE)),
  );
  const [localError, setLocalError] = useState<string | null>(null);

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
    <Dialog
      title="Schedule publication"
      description={title}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="schedule-form"
            variant="primary"
            icon="calendar"
            pending={submitting}
          >
            Schedule
          </Button>
        </>
      }
    >
      <form id="schedule-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor={fieldId} className="block text-sm font-medium text-ink">
            Publish at
          </label>
          <input
            id={fieldId}
            type="datetime-local"
            required
            autoFocus
            value={value}
            min={toLocalInputValue(new Date(Date.now() + MINUTE))}
            max={toLocalInputValue(new Date(Date.now() + maxDays * DAY))}
            aria-describedby={isValidDate ? hintId : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              setLocalError(null);
            }}
            className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink transition-colors hover:border-line-strong"
          />
          {isValidDate && (
            <p id={hintId} className="text-xs text-muted">
              Goes live {parsed.toLocaleString()} (
              {Intl.DateTimeFormat().resolvedOptions().timeZone}).
            </p>
          )}
        </div>

        <Alert tone="info">A scheduled article stays private until its time arrives.</Alert>

        {message && <Alert tone="error">{message}</Alert>}
      </form>
    </Dialog>
  );
}
