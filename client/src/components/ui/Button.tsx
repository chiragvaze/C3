import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Spinner } from './Spinner';
import { buttonClass, type ButtonSize, type ButtonVariant } from './buttonStyles';

/**
 * The one button in the product (docs/UI-UX.md §13).
 *
 * Every clickable control routes through `buttonClass`, so heights, radii,
 * focus rings and hover states cannot drift page by page. Links that look like
 * buttons import `buttonClass` directly and stay anchors, because navigation
 * is not a button (docs/UI-UX.md §15).
 */
interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  /** Shows a spinner and blocks further clicks while a mutation is in flight. */
  pending?: boolean;
  /** Leading glyph. Decorative — the label carries the meaning. */
  icon?: IconName;
  children?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  pending = false,
  icon,
  disabled,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const iconOnly = children === undefined;

  return (
    <button
      type={type}
      disabled={disabled ?? pending}
      aria-busy={pending || undefined}
      className={buttonClass({
        variant,
        size,
        block,
        iconOnly,
        ...(className ? { className } : {}),
      })}
      {...props}
    >
      {pending ? (
        <Spinner className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      ) : (
        icon && <Icon name={icon} className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      )}
      {children}
    </button>
  );
}
