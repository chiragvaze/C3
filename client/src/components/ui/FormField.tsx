import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { controlClass } from './buttonStyles';

/**
 * Form controls (docs/UI-UX.md §13).
 *
 * Every control here is labelled, describes its own error through
 * `aria-describedby`, and marks invalidity with `aria-invalid` — a placeholder
 * is never used as a label. Input, textarea and select share one shell so
 * heights, borders and focus rings match across every form in the product.
 */

interface FieldShellProps {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  /** Shown beside the label for genuinely optional inputs. */
  optional?: boolean;
  children: (describedBy: string | undefined, hasError: boolean) => ReactNode;
}

function FieldShell({ id, label, error, hint, optional = false, children }: FieldShellProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-ink">
          {label}
        </label>
        {optional && <span className="text-xs text-faint">Optional</span>}
      </div>

      {children(describedBy || undefined, Boolean(error))}

      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-start gap-1 text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  optional?: boolean;
}

export function FormField({ id, label, error, hint, optional, ...inputProps }: FormFieldProps) {
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} optional={optional ?? false}>
      {(describedBy, hasError) => (
        <input
          id={id}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy}
          className={controlClass(hasError, 'h-10')}
          {...inputProps}
        />
      )}
    </FieldShell>
  );
}

interface TextareaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  optional?: boolean;
}

export function TextareaField({
  id,
  label,
  error,
  hint,
  optional,
  rows = 4,
  ...textareaProps
}: TextareaFieldProps) {
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} optional={optional ?? false}>
      {(describedBy, hasError) => (
        <textarea
          id={id}
          rows={rows}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy}
          className={controlClass(hasError, 'py-2 leading-relaxed')}
          {...textareaProps}
        />
      )}
    </FieldShell>
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
  optional?: boolean;
  children: ReactNode;
}

export function SelectField({
  id,
  label,
  error,
  hint,
  optional,
  children,
  ...selectProps
}: SelectFieldProps) {
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} optional={optional ?? false}>
      {(describedBy, hasError) => (
        <select
          id={id}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy}
          className={controlClass(hasError, 'h-10 pr-8')}
          {...selectProps}
        >
          {children}
        </select>
      )}
    </FieldShell>
  );
}

interface CheckboxFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  id: string;
  label: ReactNode;
}

export function CheckboxField({ id, label, className = '', ...inputProps }: CheckboxFieldProps) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <input
        id={id}
        type="checkbox"
        className="h-4 w-4 rounded border-line-strong accent-[var(--c3-brand)] pointer-coarse:h-6 pointer-coarse:w-6"
        {...inputProps}
      />
      <label htmlFor={id} className="text-sm text-ink pointer-coarse:py-2.5">
        {label}
      </label>
    </div>
  );
}
