import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { useTheme } from '../features/theme/useTheme';
import type { ThemePreference } from '../features/theme/ThemeContext';
import { Logo } from '../components/brand/Logo';
import { Avatar } from '../components/ui/Avatar';
import { Icon, type IconName } from '../components/ui/Icon';
import { buttonClass } from '../components/ui/buttonStyles';
import {
  ACCOUNT_LINKS,
  ADMIN_LINKS,
  DISCOVER_LINKS,
  FEED_LINK,
  REVIEWER_LINKS,
  isAdminRole,
  isReviewerRole,
  profilePath,
  type NavLinkItem,
} from './navigation';

/**
 * The navigation drawer below `lg` (docs/UI-UX.md §2, §16).
 *
 * A panel that slides in from the right with the full set of destinations
 * grouped by purpose, the theme choice and sign-out — everything the desktop
 * header and account menu offer, laid out for a thumb rather than a cursor.
 * Behaves as a modal: focus moves in and is trapped, Escape and the backdrop
 * close it, and focus returns to the menu button.
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

const THEMES: ReadonlyArray<{ value: ThemePreference; label: string; icon: IconName }> = [
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
  { value: 'system', label: 'System', icon: 'monitor' },
];

export function MobileMenu({ onClose }: { onClose: () => void }) {
  const { status, user, signOut } = useAuth();
  const { preference, setPreference } = useTheme();
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();

    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;

      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, [onClose]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      onClose();
      void navigate('/', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  const signedIn = status === 'authenticated' && user !== null;

  return createPortal(
    <div className="fixed inset-0 z-50 lg:hidden">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/45 backdrop-blur-[2px]"
      />

      <div
        ref={panelRef}
        id="mobile-navigation"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="absolute inset-y-0 right-0 flex w-[min(22rem,88vw)] animate-[drawer_320ms_var(--ease-out-quint)] flex-col border-l border-line bg-elevated shadow-pop"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-4">
          <Logo variant="wordmark" size="sm" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className={buttonClass({ variant: 'ghost', size: 'md', iconOnly: true })}
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        {/* Any link inside navigates, so the drawer closes with the same tap. */}
        <nav
          aria-label="Mobile"
          className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('a')) onClose();
          }}
        >
          {signedIn && (
            <Link
              to={profilePath(user.profile.username)}
              className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3 shadow-card transition-colors hover:border-line-strong"
            >
              <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">
                  {user.profile.fullName}
                </span>
                <span className="block truncate text-xs text-muted">
                  @{user.profile.username} · View profile
                </span>
              </span>
              <Icon name="chevronRight" className="h-4 w-4 text-faint" />
            </Link>
          )}

          {signedIn && (
            <Link
              to="/write"
              className={buttonClass({ variant: 'primary', size: 'lg', block: true })}
            >
              <Icon name="pen" className="h-4 w-4" />
              Write an article
            </Link>
          )}

          <Section
            title="Discover"
            links={signedIn ? [FEED_LINK, ...DISCOVER_LINKS] : DISCOVER_LINKS}
          />

          {signedIn && <Section title="Your space" links={ACCOUNT_LINKS} />}
          {signedIn && isReviewerRole(user.role) && (
            <Section title="Reviewing" links={REVIEWER_LINKS} />
          )}
          {signedIn && isAdminRole(user.role) && (
            <Section title="Administration" links={ADMIN_LINKS} />
          )}

          {status === 'anonymous' && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Link to="/login" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
                Sign in
              </Link>
              <Link to="/register" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                Join Core Coding Club
              </Link>
            </div>
          )}
        </nav>

        <div className="shrink-0 space-y-3 border-t border-line px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <fieldset>
            <legend className="mb-2 font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
              Appearance
            </legend>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1">
              {THEMES.map((theme) => {
                const selected = preference === theme.value;
                return (
                  <button
                    key={theme.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setPreference(theme.value);
                    }}
                    className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors pointer-coarse:h-11 ${
                      selected
                        ? 'bg-brand text-on-brand'
                        : 'text-muted hover:bg-subtle hover:text-ink'
                    }`}
                  >
                    <Icon name={theme.icon} className="h-3.5 w-3.5" />
                    {theme.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {signedIn && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              className={buttonClass({ variant: 'ghost', size: 'md', block: true })}
            >
              <Icon name="logOut" className="h-4 w-4" />
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Section({ title, links }: { title: string; links: readonly NavLinkItem[] }) {
  return (
    <div>
      <p className="px-2 pb-1.5 font-mono text-[0.625rem] font-medium tracking-[0.14em] text-faint uppercase">
        {title}
      </p>
      <ul className="space-y-0.5">
        {links.map((link) => (
          <li key={link.to}>
            <NavLink
              to={link.to}
              className={({ isActive }) =>
                `flex h-11 items-center gap-3 rounded-lg px-2.5 text-[0.9375rem] font-medium transition-colors ${
                  isActive ? 'bg-accent-soft text-ink' : 'text-muted hover:bg-subtle hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-md border ${
                      isActive
                        ? 'border-accent/30 bg-surface text-accent'
                        : 'border-line bg-surface text-faint'
                    }`}
                  >
                    <Icon name={link.icon} className="h-4 w-4" />
                  </span>
                  {link.label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
