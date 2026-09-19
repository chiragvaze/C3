import { useEffect, useId, useRef, useState } from 'react';
import * as engagementApi from './engagement.api';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from './engagement.types';

/**
 * Report an article or a comment (docs/PRD.md §26, docs/USER-FLOWS.md §20).
 *
 * Exactly the five documented reasons and nothing else — the documented report
 * shape has no free-text field, so there is no message box here.
 *
 * The reader is told the report was received; what happens next is a
 * moderation decision they have no visibility into during this phase.
 */

interface ReportDialogProps {
  target: { kind: 'article' | 'comment'; id: string; label: string };
  onClose: () => void;
}

export function ReportDialog({ target, onClose }: ReportDialogProps) {
  const headingId = useId();
  const firstOptionRef = useRef<HTMLInputElement>(null);

  const [reason, setReason] = useState<ReportReason>('SPAM');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    firstOptionRef.current?.focus();

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }

    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl"
      >
        <h2 id={headingId} className="text-lg font-semibold text-slate-900">
          Report this {target.kind}
        </h2>
        <p className="mt-1 truncate text-sm text-slate-600">{target.label}</p>

        {done ? (
          <div className="mt-4 space-y-4">
            <Alert tone="success">
              Thank you. Your report has been sent to the committee for review.
            </Alert>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-700">
                Why are you reporting this?
              </legend>

              {REPORT_REASONS.map((option, index) => (
                <label key={option} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    ref={index === 0 ? firstOptionRef : undefined}
                    type="radio"
                    name="reason"
                    value={option}
                    checked={reason === option}
                    onChange={() => {
                      setReason(option);
                    }}
                    className="h-4 w-4"
                  />
                  {REPORT_REASON_LABELS[option]}
                </label>
              ))}
            </fieldset>

            {error && <Alert tone="error">{error}</Alert>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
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
                {submitting ? 'Sending…' : 'Send report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
