import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { ThemeToggle } from '../features/theme/ThemeToggle';
import { UserMenu } from './UserMenu';
import { Avatar } from '../components/ui/Avatar';
import { Icon, type IconName } from '../components/ui/Icon';
import { Button } from '../components/ui/Button';
import { buttonClass } from '../components/ui/buttonStyles';

/**
 * The application header (docs/UI-UX.md §2).
 *
 * Public discovery lives in the bar itself; everything personal is behind the
 * account menu. Below `lg` the same links move into a slide-over panel rather
 * than wrapping — a nav that wraps to three rows is what pushes a phone layout
 * sideways.
 */

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Authenticated-only entries, e.g. the personalized feed. */
  requiresAuth?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { to: '/explore', label: 'Explore', icon: 'compass' },
  { to: '/trending', label: 'Trending', icon: 'trending' },
  { to: '/featured', label: 'Featured', icon: 'star' },
  { to: '/categories', label: 'Categories', icon: 'layers' },
  { to: '/feed', label: 'My feed', icon: 'home', requiresAuth: true },
];

function navLinkClass(isActive: boolean): string {
  return `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-subtle text-ink' : 'text-muted hover:bg-subtle hover:text-ink'
  }`;
}

export function AppHeader() {
  const { status, user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const visibleItems = NAV_ITEMS.filter((item) => !item.requiresAuth || status === 'authenticated');

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Link
          to="/"
          className="flex shrink-0 items-baseline gap-2 rounded-lg px-1 py-1 transition-opacity hover:opacity-80"
        >
          <span className="font-serif text-xl font-semibold tracking-tight text-ink">CCC</span>
          <span className="hidden text-xs text-faint sm:inline">College publication</span>
        </Link>

        <nav aria-label="Main" className="ml-2 hidden items-center gap-0.5 lg:flex">
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => navLinkClass(isActive)}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <Link
            to="/explore"
            aria-label="Search articles"
            className={buttonClass({ variant: 'ghost', size: 'md', iconOnly: true })}
          >
            <Icon name="search" className="h-4.5 w-4.5" />
          </Link>

          <ThemeToggle />

          {status === 'anonymous' && (
            <>
              <Link
                to="/login"
                className={`hidden sm:inline-flex ${buttonClass({ variant: 'ghost', size: 'md' })}`}
              >
                Sign in
              </Link>
              <Link to="/register" className={buttonClass({ variant: 'primary', size: 'md' })}>
                Register
              </Link>
            </>
          )}

          {status === 'authenticated' && user && (
            <>
              <Link
                to="/write"
                className={`hidden sm:inline-flex ${buttonClass({ variant: 'primary', size: 'md' })}`}
              >
                <Icon name="pen" className="h-4 w-4" />
                Write
              </Link>
              <div className="hidden lg:block">
                <UserMenu user={user} />
              </div>
            </>
          )}

          <Button
            variant="ghost"
            size="md"
            icon={menuOpen ? 'close' : 'menu'}
            onClick={() => {
              setMenuOpen((current) => !current);
            }}
            aria-expanded={menuOpen}
            aria-controls="mobile-navigation"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="lg:hidden"
          />
        </div>
      </div>

      {menuOpen && (
        <div
          id="mobile-navigation"
          className="animate-fade-in border-t border-line bg-canvas lg:hidden"
        >
          <nav
            aria-label="Mobile"
            className="mx-auto max-w-6xl space-y-1 px-4 py-3 sm:px-6"
            onClick={() => {
              // Any link inside the panel navigates, so the panel closes with
              // the same click that opened the page.
              setMenuOpen(false);
            }}
          >
            {visibleItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive ? 'bg-subtle text-ink' : 'text-muted hover:bg-subtle hover:text-ink'
                  }`
                }
              >
                <Icon name={item.icon} className="h-4 w-4" />
                {item.label}
              </NavLink>
            ))}

            {status === 'authenticated' && user && (
              <>
                <div className="my-2 h-px bg-line" />

                <Link
                  to={`/u/${encodeURIComponent(user.profile.username)}`}
                  className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-subtle"
                >
                  <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">
                      {user.profile.fullName}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      @{user.profile.username}
                    </span>
                  </span>
                </Link>

                <MobileLink to="/write" icon="pen" label="Write an article" />
                <MobileLink to="/dashboard/articles" icon="fileText" label="My articles" />
                <MobileLink to="/saved" icon="bookmark" label="Saved" />
                <MobileLink to="/dashboard/analytics" icon="barChart" label="Analytics" />
                <MobileLink to="/settings/profile" icon="sliders" label="Settings" />

                {(user.role === 'REVIEWER' || user.role === 'ADMIN') && (
                  <>
                    <div className="my-2 h-px bg-line" />
                    <MobileLink to="/reviews" icon="check" label="Review queue" />
                  </>
                )}

                {user.role === 'ADMIN' && (
                  <>
                    <MobileLink to="/admin/publishing" icon="send" label="Publishing" />
                    <MobileLink to="/admin/analytics" icon="barChart" label="Platform analytics" />
                    <MobileLink to="/admin/moderation" icon="shield" label="Moderation" />
                    <MobileLink to="/admin/users" icon="users" label="User management" />
                  </>
                )}
              </>
            )}

            {status === 'anonymous' && (
              <>
                <div className="my-2 h-px bg-line" />
                <MobileLink to="/login" icon="user" label="Sign in" />
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

function MobileLink({ to, icon, label }: { to: string; icon: IconName; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
          isActive ? 'bg-subtle text-ink' : 'text-muted hover:bg-subtle hover:text-ink'
        }`
      }
    >
      <Icon name={icon} className="h-4 w-4" />
      {label}
    </NavLink>
  );
}
