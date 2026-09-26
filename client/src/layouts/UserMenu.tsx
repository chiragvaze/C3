import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import type { AuthUser } from '../features/auth/auth.types';
import { Avatar } from '../components/ui/Avatar';
import { Icon, type IconName } from '../components/ui/Icon';

/**
 * The account menu in the header (docs/UI-UX.md §2).
 *
 * Everything personal or role-specific lives here rather than in the top bar,
 * so the primary navigation stays short enough to read. The admin and reviewer
 * groups are shown by role — a convenience only: every one of these routes is
 * authorised again on the server (docs/SECURITY.md §1).
 */

interface MenuLink {
  to: string;
  label: string;
  icon: IconName;
}

const ACCOUNT_LINKS: readonly MenuLink[] = [
  { to: '/dashboard/articles', label: 'My articles', icon: 'fileText' },
  { to: '/saved', label: 'Saved', icon: 'bookmark' },
  { to: '/dashboard/analytics', label: 'Analytics', icon: 'barChart' },
  { to: '/settings/profile', label: 'Settings', icon: 'sliders' },
];

const REVIEWER_LINKS: readonly MenuLink[] = [
  { to: '/reviews', label: 'Review queue', icon: 'check' },
];

const ADMIN_LINKS: readonly MenuLink[] = [
  { to: '/admin/publishing', label: 'Publishing', icon: 'send' },
  { to: '/admin/analytics', label: 'Platform analytics', icon: 'barChart' },
  { to: '/admin/moderation', label: 'Moderation', icon: 'shield' },
  { to: '/admin/users', label: 'User management', icon: 'users' },
];

const ITEM_CLASS =
  'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink transition-colors hover:bg-subtle';

export function UserMenu({ user }: { user: AuthUser }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      void navigate('/', { replace: true });
    } finally {
      setSigningOut(false);
      setOpen(false);
    }
  }

  const isReviewer = user.role === 'REVIEWER' || user.role === 'ADMIN';
  const isAdmin = user.role === 'ADMIN';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((current) => !current);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-1.5 rounded-full p-0.5 pr-1.5 transition-colors hover:bg-subtle"
      >
        <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="sm" />
        <span className="sr-only">Account menu for {user.profile.username}</span>
        <Icon name="chevronDown" className="h-3.5 w-3.5 text-faint" />
      </button>

      {open && (
        <div
          role="menu"
          onClick={() => {
            // Every item here navigates or signs out; closing on the click
            // keeps the menu from lingering over the next page.
            setOpen(false);
          }}
          className="animate-rise absolute right-0 z-50 mt-2 w-60 origin-top-right rounded-xl border border-line bg-elevated p-1.5 shadow-pop"
        >
          <Link
            to={`/u/${encodeURIComponent(user.profile.username)}`}
            role="menuitem"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors hover:bg-subtle"
          >
            <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="md" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-ink">
                {user.profile.fullName}
              </span>
              <span className="block truncate text-xs text-muted">@{user.profile.username}</span>
            </span>
          </Link>

          <div className="my-1.5 h-px bg-line" />

          {ACCOUNT_LINKS.map((link) => (
            <Link key={link.to} to={link.to} role="menuitem" className={ITEM_CLASS}>
              <Icon name={link.icon} className="h-4 w-4 text-faint" />
              {link.label}
            </Link>
          ))}

          {isReviewer && (
            <>
              <div className="my-1.5 h-px bg-line" />
              <p className="px-2.5 py-1 text-xs font-medium tracking-wide text-faint uppercase">
                {isAdmin ? 'Administration' : 'Reviewing'}
              </p>
              {REVIEWER_LINKS.map((link) => (
                <Link key={link.to} to={link.to} role="menuitem" className={ITEM_CLASS}>
                  <Icon name={link.icon} className="h-4 w-4 text-faint" />
                  {link.label}
                </Link>
              ))}
              {isAdmin &&
                ADMIN_LINKS.map((link) => (
                  <Link key={link.to} to={link.to} role="menuitem" className={ITEM_CLASS}>
                    <Icon name={link.icon} className="h-4 w-4 text-faint" />
                    {link.label}
                  </Link>
                ))}
            </>
          )}

          <div className="my-1.5 h-px bg-line" />

          <button
            type="button"
            role="menuitem"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            className={`${ITEM_CLASS} w-full disabled:opacity-60`}
          >
            <Icon name="logOut" className="h-4 w-4 text-faint" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
}
