import { Link } from 'react-router-dom';
import { Logo } from '../components/brand/Logo';

/**
 * Footer (docs/UI-UX.md §3, §17).
 *
 * Carries the committee identity and the same discovery links as the header,
 * so the bottom of a long article is not a dead end. College branding stays
 * subtle: C3 is the product.
 */

const SECTIONS: ReadonlyArray<{
  heading: string;
  links: ReadonlyArray<{ to: string; label: string }>;
}> = [
  {
    heading: 'Read',
    links: [
      { to: '/articles', label: 'Latest articles' },
      { to: '/trending', label: 'Trending' },
      { to: '/featured', label: 'Featured' },
    ],
  },
  {
    heading: 'Discover',
    links: [
      { to: '/explore', label: 'Explore & search' },
      { to: '/categories', label: 'Categories' },
    ],
  },
  {
    heading: 'Contribute',
    links: [
      { to: '/write', label: 'Write an article' },
      { to: '/register', label: 'Create an account' },
    ],
  },
];

export function AppFooter() {
  return (
    <footer
      data-chrome="footer"
      className="relative mt-20 border-t border-line bg-surface/50 pb-24 lg:pb-0"
    >
      {/* A hairline of brand light along the top edge. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -top-px mx-auto h-px max-w-3xl bg-linear-to-r from-transparent via-accent/50 to-transparent"
      />

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.6fr_repeat(3,1fr)]">
        <div className="space-y-4">
          <Link to="/" aria-label="C3 home" className="inline-flex rounded-lg">
            <Logo variant="lockup" size="md" />
          </Link>
          <p className="max-w-xs text-sm leading-relaxed text-muted">
            The Core Coding Committee's publication platform — technical writing by students and
            faculty, reviewed by the committee and published for the whole college.
          </p>
        </div>

        {SECTIONS.map((section) => (
          <div key={section.heading} className="space-y-3.5">
            <h2 className="font-mono text-[0.6875rem] font-medium tracking-[0.14em] text-faint uppercase">
              {section.heading}
            </h2>
            <ul className="space-y-2.5">
              {section.links.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="link-underline text-sm text-muted transition-colors hover:text-ink"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Core Coding Committee</p>
          <p className="flex items-center gap-2 font-mono">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-positive" />
            Published work stays in the college archive.
          </p>
        </div>
      </div>
    </footer>
  );
}
