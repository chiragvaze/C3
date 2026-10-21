import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../../components/brand/Logo';
import { LazyCampusScene } from '../../components/brand/LazyCampusScene';
import { Icon, type IconName } from '../../components/ui/Icon';

/**
 * The frame shared by every authentication screen.
 *
 * Sign-in, registration, password reset and verification are one flow as far
 * as a reader is concerned, so they get one card, one heading treatment and
 * one footer area instead of five slightly different pages. On wide screens a
 * short editorial introduction sits beside the form; on a phone the form
 * stands alone.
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
  { icon: 'check', text: 'Every article is peer-reviewed before it goes live.' },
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
      {/* The publication introducing itself beside the form — wide screens
          only; on a phone the form stands alone. Repeats nothing the form
          needs, so it is hidden from assistive technology. */}
      <aside aria-hidden="true" className="hidden pt-6 lg:sticky lg:top-24 lg:block">
        <Logo variant="lockup" size="md" animated />
        <p className="mt-10 font-display text-[2.75rem] leading-[1.05] font-medium tracking-[-0.015em] text-ink">
          Where the college
          <br />
          <span className="text-warm">writes about code.</span>
        </p>
        <p className="mt-5 max-w-sm text-[0.9375rem] leading-relaxed text-muted">
          Join Core Coding Club's publication — read freely, write when you are ready.
        </p>
        <ul className="mt-8 max-w-sm divide-y divide-line border-y border-line">
          {POINTS.map((point) => (
            <li key={point.text} className="flex gap-3 py-3.5 text-sm text-muted">
              <Icon name={point.icon} className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span className="leading-snug">{point.text}</span>
            </li>
          ))}
        </ul>
      </aside>

      <div className={`mx-auto w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="mb-6 flex justify-center lg:hidden">
          <Link to="/" aria-label="Core Coding Club home" className="rounded-lg">
            <Logo variant="wordmark" size="lg" animated />
          </Link>
        </div>

        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          {/* The short forms open on the campus, as the publication's own
              sign-in card does; the longer registration form goes straight
              to its fields. */}
          {!wide && (
            <div className="h-28 border-b border-line sm:h-36">
              <LazyCampusScene variant="cover" className="h-full w-full" />
            </div>
          )}
          <div className="p-6 sm:p-8">
            <header className="mb-7 space-y-2">
              <h1 className="text-[1.75rem] leading-tight font-medium text-ink sm:text-[2rem]">
                {title}
              </h1>
              {description && <p className="text-sm leading-relaxed text-muted">{description}</p>}
            </header>

            {children}
          </div>
        </div>

        {footer && <div className="mt-6 space-y-2 text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  );
}
