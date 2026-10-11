import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { INLINE_ERROR_TYPES, type InlineErrorType } from '../review.types';
import { errorTypeLabel } from './annotationItems';

/**
 * The compact comment editor for one passage (create or edit).
 *
 * Shows the selected passage read-only above the note so the reviewer can see
 * exactly what they are commenting on. Plain text only — the comment is never
 * rendered as markup anywhere (docs/SECURITY.md §9).
 */

export const MAX_COMMENT_LENGTH = 2000;

interface Props {
  mode: 'create' | 'edit';
  passage: string;
  initialComment?: string;
  initialErrorType?: InlineErrorType;
  onSave: (value: { comment: string; errorType: InlineErrorType }) => void;
  onCancel: () => void;
}

export function AnnotationDialog({
  mode,
  passage,
  initialComment = '',
  initialErrorType = 'CLARITY',
  onSave,
  onCancel,
}: Props) {
  const typeId = useId();
  const commentId = useId();
  const counterId = useId();
  const [comment, setComment] = useState(initialComment);
  const [errorType, setErrorType] = useState<InlineErrorType>(initialErrorType);
  const trimmed = comment.trim();

  // `Dialog` re-runs its focus handling whenever `onClose` changes identity.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });
  const cancel = useCallback(() => {
    onCancelRef.current();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (trimmed === '') return;
    onSave({ comment: trimmed, errorType });
  }

  return (
    <Dialog
      title={mode === 'create' ? 'Comment on this passage' : 'Edit comment'}
      onClose={cancel}
      footer={
        <>
          <Button variant="secondary" onClick={cancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            form={`${commentId}-form`}
            disabled={trimmed === ''}
          >
            {mode === 'create' ? 'Save comment' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id={`${commentId}-form`} onSubmit={submit} className="space-y-3">
        <blockquote className="max-h-32 overflow-y-auto rounded-lg border-l-2 border-highlight bg-highlight-soft px-3 py-2 text-sm text-ink">
          {passage}
        </blockquote>

        <div className="space-y-1">
          <label htmlFor={typeId} className="block text-xs font-medium text-ink">
            Issue type
          </label>
          <select
            id={typeId}
            value={errorType}
            onChange={(event) => {
              setErrorType(event.target.value as InlineErrorType);
            }}
            className="h-9 w-full rounded-lg border border-line bg-surface px-2 text-sm text-ink"
          >
            {INLINE_ERROR_TYPES.map((type) => (
              <option key={type} value={type}>
                {errorTypeLabel(type)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor={commentId} className="block text-xs font-medium text-ink">
            What should change here?
          </label>
          <textarea
            id={commentId}
            rows={4}
            value={comment}
            maxLength={MAX_COMMENT_LENGTH}
            aria-describedby={counterId}
            placeholder="For example: please provide a credible source and a specific example."
            onChange={(event) => {
              setComment(event.target.value);
            }}
            className="w-full rounded-lg border border-line bg-surface px-2.5 py-2 text-sm text-ink placeholder:text-faint"
          />
          <p id={counterId} className="text-right text-xs text-faint">
            {comment.length} / {MAX_COMMENT_LENGTH}
          </p>
        </div>
      </form>
    </Dialog>
  );
}
