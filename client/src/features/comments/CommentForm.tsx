import { useId, useState } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';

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
  const fieldId = useId();
  const counterId = useId();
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
      <label className="sr-only" htmlFor={fieldId}>
        {placeholder}
      </label>
      <textarea
        id={fieldId}
        value={content}
        autoFocus={autoFocus}
        rows={3}
        placeholder={placeholder}
        aria-describedby={counterId}
        aria-invalid={tooLong || undefined}
        onChange={(event) => {
          setContent(event.target.value);
          setError(null);
        }}
        className={`w-full rounded-lg border bg-surface px-3 py-2.5 text-sm leading-relaxed text-ink transition-colors placeholder:text-faint ${
          tooLong ? 'border-danger' : 'border-line hover:border-line-strong'
        }`}
      />

      <div className="flex items-center justify-between gap-3">
        <span
          id={counterId}
          className={`text-xs tabular-nums ${tooLong ? 'font-medium text-danger' : 'text-faint'}`}
        >
          {trimmed.length} / {COMMENT_MAX_LENGTH}
        </span>

        <div className="flex gap-2">
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!canSubmit}
            pending={submitting}
          >
            {submitLabel}
          </Button>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
    </form>
  );
}
