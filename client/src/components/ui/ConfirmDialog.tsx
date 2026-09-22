import type { ReactNode } from 'react';
import { Dialog } from './Dialog';
import { Button } from './Button';
import { Alert } from './Alert';

/**
 * Confirmation for an action that is hard to undo (docs/UI-UX.md §13).
 *
 * Used by moderation, publishing and draft deletion. The confirming button
 * carries the danger treatment only when the action really is destructive, so
 * red keeps meaning something.
 */
interface ConfirmDialogProps {
  title: string;
  description?: ReactNode;
  /** Extra consequence spelled out in the body, e.g. what the reader will see. */
  detail?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  description,
  detail,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'default',
  pending = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog
      title={title}
      {...(description ? { description } : {})}
      onClose={onCancel}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'dangerSolid' : 'primary'}
            onClick={onConfirm}
            pending={pending}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-muted">
        {detail}
        {error && <Alert tone="error">{error}</Alert>}
      </div>
    </Dialog>
  );
}
