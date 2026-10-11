import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { Avatar } from '../components/ui/Avatar';
import { Icon, type IconName } from '../components/ui/Icon';
import { profilePath } from './navigation';

/**
 * The bottom tab bar on phones and small tablets (below `lg`).
 *
 * Five thumb-reachable destinations with the primary action — writing — in
 * the middle as a raised button. Everything else lives in the drawer. Hidden
 * in the editor and on an article page, which bring their own bars, and padded for the home indicator on notched phones.
 */

interface Tab {
  to: string;
  label: string;
  icon?: IconName;
  end?: boolean;
}

export function MobileTabBar() {
  const { status, user } = useAuth();
  const { pathname } = useLocation();

  // The editor needs the space for the keyboard; an article page has its own
  // action bar in this slot.
  if (pathname.startsWith('/write') || /^\/articles\/[^/]+/.test(pathname)) return null;

  const signedIn = status === 'authenticated' && user !== null;

  const left: Tab[] = [
    { to: '/', label: 'Home', icon: 'home', end: true },
    { to: '/explore', label: 'Explore', icon: 'compass' },
  ];
  const right: Tab[] = signedIn
    ? [
        { to: '/saved', label: 'Saved', icon: 'bookmark' },
        { to: profilePath(user.profile.username), label: 'Profile' },
      ]
    : [
        { to: '/trending', label: 'Trending', icon: 'trending' },
        { to: '/login', label: 'Sign in', icon: 'logIn' },
      ];

  return (
    <nav
      data-chrome="tabbar"
      aria-label="Primary"
      className="glass fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-2">
        {left.map((tab) => (
          <TabItem key={tab.to} tab={tab} />
        ))}

        <li className="flex justify-center">
          <NavLink
            to={signedIn ? '/write' : '/register'}
            aria-label={signedIn ? 'Write an article' : 'Join Core Coding Club'}
            className="flex h-12 w-12 -translate-y-2 items-center justify-center rounded-2xl bg-brand text-on-brand shadow-glow ring-4 ring-canvas transition-transform duration-150 ease-out-quint active:scale-95"
          >
            <Icon name={signedIn ? 'pen' : 'userPlus'} className="h-5 w-5" />
          </NavLink>
        </li>

        {right.map((tab) =>
          tab.icon ? (
            <TabItem key={tab.to} tab={tab} />
          ) : (
            <li key={tab.to}>
              <NavLink
                to={tab.to}
                className={({ isActive }) =>
                  `flex h-14 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium transition-colors ${
                    isActive ? 'text-ink' : 'text-faint'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {user && (
                      <Avatar
                        name={user.profile.fullName}
                        src={user.profile.profilePhoto}
                        size="xs"
                        className={isActive ? 'ring-2 ring-accent' : ''}
                      />
                    )}
                    {tab.label}
                  </>
                )}
              </NavLink>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

function TabItem({ tab }: { tab: Tab }) {
  return (
    <li>
      <NavLink
        to={tab.to}
        {...(tab.end ? { end: true } : {})}
        className={({ isActive }) =>
          `relative flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-medium transition-colors ${
            isActive ? 'text-ink' : 'text-faint hover:text-muted'
          }`
        }
      >
        {({ isActive }) => (
          <>
            {/* The active tab's glyph sits in a soft pill — a clear "you are
                here" that does not rely on colour alone. */}
            <span
              aria-hidden="true"
              className={`flex h-7 w-12 items-center justify-center rounded-full transition-[background-color,transform] duration-200 ease-out-quint ${
                isActive ? 'bg-accent-soft' : 'scale-90'
              }`}
            >
              <Icon
                name={tab.icon ?? 'home'}
                className={`h-5 w-5 ${isActive ? 'text-accent' : ''}`}
                {...(isActive ? { strokeWidth: 2 } : {})}
              />
            </span>
            {tab.label}
          </>
        )}
      </NavLink>
    </li>
  );
}
