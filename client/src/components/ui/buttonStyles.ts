/**
 * Button styling, kept apart from the component itself.
 *
 * Links that look like buttons need these classes without being buttons, and
 * a module that exports both a component and a helper breaks fast refresh —
 * so the vocabulary lives here and `Button.tsx` exports only the component.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSolid';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-on-brand hover:bg-brand-hover shadow-card',
  secondary: 'border border-line bg-surface text-ink hover:bg-subtle hover:border-line-strong',
  ghost: 'text-muted hover:bg-subtle hover:text-ink',
  danger: 'border border-danger/35 bg-danger-soft text-danger hover:border-danger/60',
  // `text-canvas` rather than a fixed white: the canvas is near-white in light
  // mode and near-black in dark, so the label stays readable on both reds.
  dangerSolid: 'bg-danger text-canvas hover:bg-danger-hover shadow-card',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-9.5 gap-2 px-3.5 text-sm',
  lg: 'h-11 gap-2 px-5 text-sm',
};

const ICON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 w-8',
  md: 'h-9.5 w-9.5',
  lg: 'h-11 w-11',
};

interface ButtonClassOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  iconOnly?: boolean;
  className?: string;
}

export function buttonClass({
  variant = 'secondary',
  size = 'md',
  block = false,
  iconOnly = false,
  className = '',
}: ButtonClassOptions = {}): string {
  return [
    'inline-flex shrink-0 items-center justify-center rounded-lg font-medium transition-colors',
    'disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55',
    VARIANTS[variant],
    iconOnly ? `${ICON_SIZES[size]} p-0` : SIZES[size],
    block ? 'w-full' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Shared control shell for inputs, selects and textareas. */
export function controlClass(hasError: boolean, extra = ''): string {
  return [
    'w-full rounded-lg border bg-surface px-3 text-sm text-ink transition-colors placeholder:text-faint',
    'disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted',
    hasError ? 'border-danger' : 'border-line hover:border-line-strong',
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

/** A standalone select for toolbars and filters, where the label sits inline. */
export function selectClass(): string {
  return controlClass(false, 'h-9 pr-8');
}
