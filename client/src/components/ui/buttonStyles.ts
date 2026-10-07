/**
 * Button styling, kept apart from the component itself.
 *
 * Links that look like buttons need these classes without being buttons, and
 * a module that exports both a component and a helper breaks fast refresh —
 * so the vocabulary lives here and `Button.tsx` exports only the component.
 *
 * Every variant shares one interaction model: a one-pixel lift on hover, a
 * slight press on click, and the global focus ring. Only `transform`,
 * `box-shadow` and colours transition, so nothing here triggers layout.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'glass' | 'ghost' | 'danger' | 'dangerSolid';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: [
    'bg-brand text-on-brand',
    'shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18),0_1px_2px_0_rgb(0_0_0/0.2)]',
    'hover:bg-brand-hover hover:shadow-glow',
  ].join(' '),
  secondary:
    'border border-line bg-surface text-ink shadow-card hover:border-line-strong hover:bg-subtle',
  glass: 'glass border text-ink hover:border-line-strong',
  ghost: 'text-muted hover:bg-subtle hover:text-ink',
  danger: 'border border-danger/30 bg-danger-soft text-danger hover:border-danger/60',
  // `text-canvas` rather than a fixed white: the canvas is near-white in light
  // mode and near-black in dark, so the label stays readable on both reds.
  dangerSolid: 'bg-danger text-canvas shadow-card hover:bg-danger-hover',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-9.5 gap-2 px-3.5 text-sm',
  lg: 'h-11 gap-2 px-5 text-sm',
};

const ICON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 w-8',
  // Thumb-sized on touch screens (44px), cursor-sized elsewhere.
  md: 'h-9.5 w-9.5 pointer-coarse:h-11 pointer-coarse:w-11',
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
    'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg font-medium whitespace-nowrap select-none',
    'transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out-quint',
    'not-disabled:hover:-translate-y-px not-disabled:active:translate-y-0 not-disabled:active:scale-[0.98]',
    'disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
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
    'w-full rounded-lg border bg-surface px-3 text-sm text-ink shadow-card placeholder:text-faint',
    'transition-[border-color,box-shadow,background-color] duration-150 ease-out-quint',
    'focus:outline-none focus-visible:outline-none focus:ring-4',
    'disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted',
    hasError
      ? 'border-danger focus:border-danger focus:ring-danger-soft'
      : 'border-line hover:border-line-strong focus:border-accent/70 focus:ring-accent-soft',
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

/** A standalone select for toolbars and filters, where the label sits inline. */
export function selectClass(): string {
  return controlClass(false, 'h-9 pr-8');
}
