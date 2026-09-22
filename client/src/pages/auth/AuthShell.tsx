import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * The frame shared by every authentication screen.
 *
 * Sign-in, registration, password reset and verification are one flow as far
 * as a reader is concerned, so they get one card, one heading treatment and
 * one footer area instead of five slightly different pages.
 */
interface AuthShellProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** Links under the card — "forgot password", "create an account", and so on. */
  footer?: ReactNode;
  /** Registration needs more room than a sign-in form. */
  width?: 'narrow' | 'wide';
}

export function AuthShell({
  title,
  description,
  children,
  footer,
  width = 'narrow',
}: AuthShellProps) {
  return (
    <div className={`mx-auto w-full ${width === 'wide' ? 'max-w-2xl' : 'max-w-md'} py-4 sm:py-8`}>
      <div className="mb-6 text-center">
        <Link
          to="/"
          className="font-serif text-2xl font-semibold tracking-tight text-ink transition-opacity hover:opacity-80"
        >
          CCC
        </Link>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8">
        <header className="mb-6 space-y-1.5">
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          {description && <p className="text-sm text-muted">{description}</p>}
        </header>

        {children}
      </div>

      {footer && <div className="mt-5 space-y-2 text-center text-sm text-muted">{footer}</div>}
    </div>
  );
}
