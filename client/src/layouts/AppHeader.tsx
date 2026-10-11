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
import { useScrolled } from '../hooks/motion';
import { DISCOVER_LINKS, FEED_LINK } from './navigation';

/**
 * The application header (docs/UI-UX.md §2).
 *
 * A floating bar that sits flush with the page at the top and turns into a
 * compact glass panel once the reader scrolls — the only place, with menus
 * and the palette, where glass is used for chrome.
 *
 * Desktop carries discovery, search, theme, Write and the account menu.
 * Below `lg` the bar keeps only the logo, search and a menu button; primary
 * destinations move to the bottom tab bar and everything else to a drawer,
 * rather than squeezing the desktop bar onto a phone.
 */

export function AppHeader() {
  const { status, user } = useAuth();
  const palette = useCommandPalette();
  const scrolled = useScrolled(12);
  const [menuOpen, setMenuOpen] = useState(false);
  // Stable, so the drawer's focus-trap effect does not re-run on every
  // header render (the header re-renders when the scroll state flips).
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);

  const signedIn = status === 'authenticated' && user !== null;
  const links = signedIn ? [...DISCOVER_LINKS, FEED_LINK] : DISCOVER_LINKS;

  return (
    <header
      data-chrome="header"
      // A fixed outer height: the bar shrinks inside it on scroll, so the page
      // below never moves when it does (no scroll-triggered layout shift).
      className={`sticky top-0 z-40 h-16 px-2 transition-[padding] duration-300 ease-out-quint sm:h-[4.25rem] sm:px-4 ${
        scrolled ? 'pt-2' : 'pt-2 sm:pt-3'
      }`}
    >
      <div
        className={`mx-auto flex max-w-6xl items-center gap-2 rounded-2xl border px-2.5 transition-[height,background-color,border-color,box-shadow] duration-300 ease-out-quint sm:px-3 ${
          scrolled ? 'glass h-13' : 'h-14 border-transparent bg-transparent shadow-none'
        }`}
      >
        <Link
          to="/"
          aria-label="Core Coding Club home"
          className="group flex shrink-0 items-center rounded-lg px-1 py-1"
        >
          {/* The header mounts once per visit, so the mark assembles on the
              first paint only — never again on navigation. */}
          <Logo
            variant="wordmark"
            size="md"
            animated
            className="transition-transform duration-300 ease-spring group-hover:scale-[1.03]"
          />
        </Link>

        <nav aria-label="Main" className="ml-3 hidden items-center gap-0.5 lg:flex">
          {links.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  isActive
                    ? 'bg-subtle text-ink after:absolute after:inset-x-3 after:-bottom-[7px] after:h-px after:bg-linear-to-r after:from-transparent after:via-accent after:to-transparent'
                    : 'text-muted hover:bg-subtle/70 hover:text-ink'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          {/* Desktop: a field-shaped trigger that teaches the shortcut. */}
          <button
            type="button"
            onClick={palette.open}
            className="group hidden h-9 w-52 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface/60 px-2.5 text-sm text-faint shadow-card transition-[border-color,background-color] duration-150 hover:border-line-strong hover:bg-surface md:flex xl:w-64"
          >
            <Icon name="search" className="h-4 w-4" />
            <span className="flex-1 text-left">Search C3…</span>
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
              className: 'md:hidden',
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
                ? 'flex h-9.5 cursor-pointer items-center gap-1 rounded-full border border-line bg-surface/60 p-0.5 pr-2 transition-colors hover:border-line-strong pointer-coarse:h-11 pointer-coarse:pr-2.5'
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
