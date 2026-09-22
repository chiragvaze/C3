import { useId, useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';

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
  const counterId = useId();
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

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
    <Dialog
      title="Request removal"
      description={title}
      onClose={onCancel}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="removal-request-form"
            variant="dangerSolid"
            pending={submitting}
          >
            Submit request
          </Button>
        </>
      }
    >
      <form id="removal-request-form" onSubmit={handleSubmit} className="space-y-4">
        <Alert tone="info">
          An administrator reviews this request. The article stays published until they decide.
        </Alert>

        <div className="space-y-1.5">
          <label htmlFor={fieldId} className="block text-sm font-medium text-ink">
            Reason
          </label>
          <textarea
            id={fieldId}
            required
            autoFocus
            rows={4}
            maxLength={REASON_MAX_LENGTH}
            value={reason}
            aria-describedby={counterId}
            onChange={(event) => {
              setReason(event.target.value);
              setLocalError(null);
            }}
            placeholder="For example: the article contains an error I cannot fix by editing."
            className="w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm leading-relaxed text-ink transition-colors placeholder:text-faint hover:border-line-strong"
          />
          <p id={counterId} className="text-xs text-faint tabular-nums">
            {reason.length}/{REASON_MAX_LENGTH}
          </p>
        </div>

        {message && <Alert tone="error">{message}</Alert>}
      </form>
    </Dialog>
  );
}
