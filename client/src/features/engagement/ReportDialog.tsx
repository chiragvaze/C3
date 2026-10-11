import { useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from './engagement.types';

/**
 * Report an article or a comment (docs/PRD.md §26, docs/USER-FLOWS.md §20).
 *
 * Exactly the five documented reasons and nothing else — the documented report
 * shape has no free-text field, so there is no message box here.
 *
 * The reader is told the report was received; what happens next is a
 * moderation decision they have no visibility into.
 */

interface ReportDialogProps {
  target: { kind: 'article' | 'comment'; id: string; label: string };
  onClose: () => void;
}

export function ReportDialog({ target, onClose }: ReportDialogProps) {
  const [reason, setReason] = useState<ReportReason>('SPAM');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (target.kind === 'article') {
        await engagementApi.reportArticle(target.id, reason);
      } else {
        await engagementApi.reportComment(target.id, reason);
      }
      setDone(true);
    } catch (caught) {
      // Covers the documented refusals: 403 for reporting your own content,
      // 409 when the article is no longer published, 401 when the session
      // lapsed, and 429 when the reporting limit is reached.
      setError(caught instanceof ApiRequestError ? caught.message : 'Could not send that report.');
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <Dialog
        title="Report sent"
        onClose={onClose}
        size="sm"
        footer={
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        }
      >
        <Alert tone="success">
          Thank you. Your report has been sent to the moderators for review.
        </Alert>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={`Report this ${target.kind}`}
      description={target.label}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="report-form"
            pending={submitting}
            icon="flag"
          >
            Send report
          </Button>
        </>
      }
    >
      <form id="report-form" onSubmit={handleSubmit} className="space-y-4">
        <fieldset className="space-y-1">
          <legend className="mb-2 text-sm font-medium text-ink">Why are you reporting this?</legend>

          {REPORT_REASONS.map((option) => (
            <label
              key={option}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${
                reason === option
                  ? 'border-accent/40 bg-accent-soft text-ink'
                  : 'border-line text-muted hover:border-line-strong hover:text-ink'
              }`}
            >
              <input
                type="radio"
                name="reason"
                value={option}
                checked={reason === option}
                onChange={() => {
                  setReason(option);
                }}
                className="h-4 w-4 accent-[var(--c3-accent)]"
              />
              {REPORT_REASON_LABELS[option]}
            </label>
          ))}
        </fieldset>

        {error && <Alert tone="error">{error}</Alert>}
      </form>
    </Dialog>
  );
}
