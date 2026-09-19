import { useState } from 'react';
import { Alert } from '../../components/ui/Alert';

/**
 * Write a comment or a reply.
 *
 * Plain text only — comments carry no markup, so there is nothing to render
 * as HTML anywhere downstream (docs/SECURITY.md §9).
 */

/** Mirrors the server's limit; the server remains the authority. */
export const COMMENT_MAX_LENGTH = 2000;

interface CommentFormProps {
  placeholder: string;
  submitLabel: string;
  initialValue?: string;
  autoFocus?: boolean;
  onSubmit: (content: string) => Promise<void>;
  onCancel?: () => void;
}

export function CommentForm({
  placeholder,
  submitLabel,
  initialValue = '',
  autoFocus = false,
  onSubmit,
  onCancel,
}: CommentFormProps) {
  const [content, setContent] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = content.trim();
  const tooLong = trimmed.length > COMMENT_MAX_LENGTH;
  const canSubmit = trimmed.length > 0 && !tooLong && !submitting;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setError(null);

    try {
      await onSubmit(trimmed);
      setContent('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not post that comment.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <label className="sr-only" htmlFor={`comment-${placeholder}`}>
        {placeholder}
      </label>
      <textarea
        id={`comment-${placeholder}`}
        value={content}
        autoFocus={autoFocus}
        rows={3}
        placeholder={placeholder}
        onChange={(event) => {
          setContent(event.target.value);
          setError(null);
        }}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
      />

      <div className="flex items-center justify-between gap-3">
        <span className={`text-xs ${tooLong ? 'font-medium text-red-600' : 'text-slate-500'}`}>
          {trimmed.length} / {COMMENT_MAX_LENGTH}
        </span>

        <div className="flex gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {submitting ? 'Posting…' : submitLabel}
          </button>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
    </form>
  );
}
