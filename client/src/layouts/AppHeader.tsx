import { useCallback, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { ThemeToggle } from '../features/theme/ThemeToggle';
import { useCommandPalette } from '../features/search/useCommandPalette';
import { modifierKeyLabel } from '../features/search/shortcut';
import { UserMenu } from './UserMenu';
import { MobileMenu } from './MobileMenu';
import { Logo } from '../components/brand/Logo';
import { Avatar } from '../components/ui/Avatar';
import { Icon } from '../components/ui/Icon';
import { Kbd } from '../components/ui/Kbd';
import { buttonClass } from '../components/ui/buttonStyles';
import { DISCOVER_LINKS, FEED_LINK } from './navigation';

/**
 * The application header (docs/UI-UX.md §2).
 *
 * A flush bar on the paper with a hairline rule beneath it, like a
 * publication's masthead strip. Its height never changes, so nothing on the
 * page moves when the reader scrolls.
 *
 * Desktop carries discovery, search, theme, Write and the account menu.
 * Below `lg` the bar keeps only the logo, search and a menu button; primary
 * destinations move to the bottom tab bar and everything else to a drawer,
 * rather than squeezing the desktop bar onto a phone.
 */

export function AppHeader() {
  const { status, user } = useAuth();
  const palette = useCommandPalette();
  const [menuOpen, setMenuOpen] = useState(false);
  // Stable, so the drawer's focus-trap effect does not re-run on every
  // header render.
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  const signedIn = status === 'authenticated' && user !== null;
  const links = signedIn ? [...DISCOVER_LINKS, FEED_LINK] : DISCOVER_LINKS;

  return (
    <header data-chrome="header" className="sticky top-0 z-40 h-16 border-b border-line bg-canvas">
      <div className="mx-auto flex h-full max-w-6xl items-center gap-2 px-3 sm:px-6">
        <Link
          to="/"
          aria-label="Core Coding Club home"
          className="flex shrink-0 items-center rounded-lg px-1 py-1"
        >
          {/* The header mounts once per visit, so the mark assembles on the
              first paint only — never again on navigation. */}
          <Logo variant="wordmark" size="md" animated />
        </Link>

        <nav aria-label="Main" className="ml-6 hidden h-full items-stretch gap-1 lg:flex">
          {links.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                // The current section is underlined in ink along the bar's
                // bottom rule, the way a publication marks its section.
                `relative flex items-center px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full ${
                  isActive
                    ? 'text-ink after:bg-ink'
                    : 'text-muted after:bg-transparent hover:text-ink'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-1.5">
          {/* Desktop: a field-shaped trigger that teaches the shortcut. */}
          <button
            type="button"
            onClick={palette.open}
            className="group hidden h-9 w-52 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-2.5 text-sm text-faint transition-[border-color] duration-150 hover:border-ink/30 md:flex lg:hidden xl:flex xl:w-auto xl:max-w-76 xl:min-w-48 xl:flex-1"
          >
            <Icon name="search" className="h-4 w-4" />
            <span className="flex-1 truncate text-left">Search articles, people, topics…</span>
            <span className="flex items-center gap-0.5">
              <Kbd>{modifierKeyLabel()}</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>

          <button
            type="button"
            onClick={palette.open}
            aria-label="Search"
            className={buttonClass({
              variant: 'ghost',
              size: 'md',
              iconOnly: true,
              // The field needs room the desktop navigation takes between
              // `lg` and `xl`; there the shortcut-teaching field becomes an icon.
              className: 'md:hidden lg:inline-flex xl:hidden',
            })}
          >
            <Icon name="search" className="h-4.5 w-4.5" />
          </button>

          <ThemeToggle className="max-sm:hidden" />

          {status === 'anonymous' && (
            <>
              <Link
                to="/login"
                className={`max-sm:hidden ${buttonClass({ variant: 'ghost', size: 'md' })}`}
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className={`max-xs:hidden ${buttonClass({ variant: 'primary', size: 'md' })}`}
              >
                Join C3
              </Link>
            </>
          )}

          {signedIn && (
            <>
              <Link
                to="/write"
                className={`max-lg:hidden ${buttonClass({ variant: 'primary', size: 'md' })}`}
              >
                <Icon name="pen" className="h-4 w-4" />
                Write
              </Link>
              <div className="hidden lg:block">
                <UserMenu user={user} />
              </div>
            </>
          )}

          {/* Below `lg`: one button opens the drawer. Signed in, it shows the
              reader's own avatar — the place a phone user expects "me". */}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(true);
            }}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label="Open menu"
            className={`lg:hidden ${
              signedIn
                ? 'flex h-9.5 cursor-pointer items-center gap-1 rounded-full border border-line-strong bg-surface p-0.5 pr-2 transition-colors hover:border-ink/30 pointer-coarse:h-11 pointer-coarse:pr-2.5'
                : buttonClass({ variant: 'ghost', size: 'md', iconOnly: true })
            }`}
          >
            {signedIn ? (
              <>
                <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="sm" />
                <Icon name="menu" className="h-4 w-4 text-muted" />
              </>
            ) : (
              <Icon name="menu" className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && <MobileMenu onClose={closeMenu} />}
    </header>
  );
}
