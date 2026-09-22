import { Link } from 'react-router-dom';

/**
 * Footer (docs/UI-UX.md §3, §17).
 *
 * Carries the committee identity and the same discovery links as the header,
 * so the bottom of a long article is not a dead end. College branding stays
 * subtle: CCC is the product.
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
    <footer className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.5fr_repeat(3,1fr)]">
        <div className="space-y-2">
          <p className="font-serif text-lg font-semibold tracking-tight text-ink">CCC</p>
          <p className="max-w-xs text-sm text-muted">
            The Core Coding Committee's publication platform — student and faculty writing, reviewed
            by the committee and published for the whole college.
          </p>
        </div>

        {SECTIONS.map((section) => (
          <div key={section.heading} className="space-y-3">
            <h2 className="text-xs font-semibold tracking-wide text-faint uppercase">
              {section.heading}
            </h2>
            <ul className="space-y-2">
              {section.links.map((link) => (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className="text-sm text-muted transition-colors hover:text-ink"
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
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-5 text-xs text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {new Date().getFullYear()} Core Coding Committee</p>
          <p>Published work stays in the college archive.</p>
        </div>
      </div>
    </footer>
  );
}
