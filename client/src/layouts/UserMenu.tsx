import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import type { AuthUser } from '../features/auth/auth.types';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { Icon } from '../components/ui/Icon';
import {
  ACCOUNT_LINKS,
  ADMIN_LINKS,
  REVIEWER_LINKS,
  isAdminRole,
  isReviewerRole,
  profilePath,
} from './navigation';

/**
 * The account menu in the header (docs/UI-UX.md §2).
 *
 * Everything personal or role-specific lives here rather than in the top bar,
 * so the primary navigation stays short enough to read. The admin and reviewer
 * groups are shown by role — a convenience only: every one of these routes is
 * authorised again on the server (docs/SECURITY.md §1).
 *
 * A menu button in the ARIA sense, like the Share menu: opening it moves
 * focus to the first item, arrow keys (and Home/End) move between items,
 * Escape closes it and puts focus back on the trigger, Tab closes it and
 * carries on.
 */

const ITEM_CLASS =
  'group flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink transition-colors duration-100 hover:bg-subtle focus-visible:bg-subtle';

const ROLE_LABELS: Record<AuthUser['role'], string> = {
  STUDENT: 'Student',
  TEACHER: 'Teacher',
  REVIEWER: 'Reviewer',
  ADMIN: 'Admin',
};

export function UserMenu({ user }: { user: AuthUser }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = () => [
    ...(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? []),
  ];

  // Move focus into the menu when it opens.
  useEffect(() => {
    if (open) items()[0]?.focus();
  }, [open]);

  // Close on a press outside, like any menu.
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [open]);

  function handleMenuKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => {
      event.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };

    switch (event.key) {
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(list.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        break;
      case 'Tab':
        setOpen(false);
        break;
      default:
        break;
    }
  }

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

  const isReviewer = isReviewerRole(user.role);
  const isAdmin = isAdminRole(user.role);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setOpen((current) => !current);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`flex cursor-pointer items-center gap-1.5 rounded-full border p-0.5 pr-2 transition-[border-color,background-color] duration-150 ${
          open
            ? 'border-line-strong bg-surface'
            : 'border-line-strong bg-surface hover:border-ink/30'
        }`}
      >
        <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="sm" />
        <span className="sr-only">Account menu for {user.profile.username}</span>
        <Icon
          name="chevronDown"
          className={`h-3.5 w-3.5 text-faint transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account"
          onKeyDown={handleMenuKey}
          onClick={() => {
            // Every item here navigates or signs out; closing on the click
            // keeps the menu from lingering over the next page.
            setOpen(false);
          }}
          className="popover animate-pop absolute right-0 z-50 mt-2.5 w-64 origin-top-right rounded-xl border p-1.5"
        >
          <Link
            to={profilePath(user.profile.username)}
            role="menuitem"
            className="flex items-center gap-3 rounded-lg px-2.5 py-2.5 transition-colors hover:bg-subtle focus-visible:bg-subtle"
          >
            <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="md" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">
                {user.profile.fullName}
              </span>
              <span className="block truncate text-xs text-muted">@{user.profile.username}</span>
            </span>
            <Badge tone={isAdmin ? 'accent' : isReviewer ? 'positive' : 'neutral'}>
              {ROLE_LABELS[user.role]}
            </Badge>
          </Link>

          <div className="my-1.5 h-px bg-line" />

          {ACCOUNT_LINKS.map((link) => (
            <Link key={link.to} to={link.to} role="menuitem" className={ITEM_CLASS}>
              <Icon
                name={link.icon}
                className="h-4 w-4 text-faint transition-colors group-hover:text-accent"
              />
              {link.label}
            </Link>
          ))}

          {isReviewer && (
            <>
              <div className="my-1.5 h-px bg-line" />
              <p className="px-2.5 pt-1 pb-1 text-xs font-semibold text-faint">
                {isAdmin ? 'Administration' : 'Reviewing'}
              </p>
              {REVIEWER_LINKS.map((link) => (
                <Link key={link.to} to={link.to} role="menuitem" className={ITEM_CLASS}>
                  <Icon
                    name={link.icon}
                    className="h-4 w-4 text-faint transition-colors group-hover:text-accent"
                  />
                  {link.label}
                </Link>
              ))}
              {isAdmin &&
                ADMIN_LINKS.map((link) => (
                  <Link key={link.to} to={link.to} role="menuitem" className={ITEM_CLASS}>
                    <Icon
                      name={link.icon}
                      className="h-4 w-4 text-faint transition-colors group-hover:text-accent"
                    />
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
            className={`${ITEM_CLASS} disabled:opacity-60`}
          >
            <Icon name="logOut" className="h-4 w-4 text-faint" />
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
}
