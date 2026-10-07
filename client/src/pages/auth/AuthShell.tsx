import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { C3Mark, Logo } from '../../components/brand/Logo';
import { Icon, type IconName } from '../../components/ui/Icon';

/**
 * The frame shared by every authentication screen.
 *
 * Sign-in, registration, password reset and verification are one flow as far
 * as a reader is concerned, so they get one card, one heading treatment and
 * one footer area instead of five slightly different pages. On wide screens a
 * brand panel sits beside the form; on a phone the form stands alone.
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

const POINTS: ReadonlyArray<{ icon: IconName; text: string }> = [
  { icon: 'pen', text: 'Write with a modern editor — drafts save as you type.' },
  { icon: 'check', text: 'Every article is reviewed by the committee before it goes live.' },
  { icon: 'bookOpen', text: 'Published work stays in the college archive, credited to you.' },
];

export function AuthShell({
  title,
  description,
  children,
  footer,
  width = 'narrow',
}: AuthShellProps) {
  const wide = width === 'wide';

  return (
    <div
      className={`mx-auto grid w-full items-start gap-10 py-2 sm:py-6 ${
        wide ? 'max-w-5xl lg:grid-cols-[0.8fr_1.2fr]' : 'max-w-5xl lg:grid-cols-[1fr_1fr]'
      }`}
    >
      <aside
        aria-hidden="true"
        className="gradient-border relative hidden overflow-hidden rounded-2xl bg-surface/60 p-8 lg:sticky lg:top-24 lg:block"
      >
        <span className="pointer-events-none absolute -top-20 -left-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
        <span className="pointer-events-none absolute -right-10 -bottom-24 h-56 w-56 rounded-full bg-signal/10 blur-3xl" />
        <C3Mark
          tone="mono"
          className="pointer-events-none absolute -right-16 -bottom-16 h-72 w-72 text-ink opacity-[0.04]"
        />

        <div className="relative space-y-10">
          <Logo variant="lockup" size="md" animated />
          <div className="space-y-3">
            <p className="text-3xl leading-tight font-bold tracking-[-0.04em] text-ink">
              Where the college
              <br />
              <span className="text-gradient">writes about code.</span>
            </p>
            <p className="max-w-sm text-sm leading-relaxed text-muted">
              Join the Core Coding Committee's publication — read freely, write when you are ready.
            </p>
          </div>
          <ul className="space-y-4">
            {POINTS.map((point) => (
              <li key={point.text} className="flex gap-3 text-sm text-muted">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-elevated text-accent">
                  <Icon name={point.icon} className="h-4 w-4" />
                </span>
                <span className="pt-1.5 leading-snug">{point.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className={`mx-auto w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="mb-6 flex justify-center lg:hidden">
          <Link to="/" aria-label="C3 home" className="rounded-lg">
            <Logo variant="wordmark" size="lg" animated />
          </Link>
        </div>

        <div className="animate-rise rounded-2xl border border-line bg-surface p-6 shadow-raised sm:p-8">
          <header className="mb-7 space-y-2">
            <h1 className="text-2xl font-bold tracking-[-0.035em] text-ink sm:text-[1.75rem]">
              {title}
            </h1>
            {description && <p className="text-sm leading-relaxed text-muted">{description}</p>}
          </header>

          {children}
        </div>

        {footer && <div className="mt-6 space-y-2 text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  );
}
