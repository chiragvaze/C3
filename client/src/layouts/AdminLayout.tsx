import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { useApiHealth } from '../hooks/useApiHealth';
import { ADMIN_LINKS, REVIEWER_LINKS } from './navigation';

/**
 * The administration console frame.
 *
 * Every admin page gets the same sub-navigation, so moving between
 * publishing, analytics, moderation and users is one click rather than a trip
 * through the account menu — plus a live readout of the API and database from
 * the public health endpoint. Purely navigational: each page, and every
 * request it makes, is authorised again on the server (docs/SECURITY.md §1).
 */
export function AdminLayout() {
  const { state } = useApiHealth();
  const links = [...ADMIN_LINKS, ...REVIEWER_LINKS];

  const status =
    state.status === 'loading'
      ? { tone: 'bg-line-strong', label: 'Checking systems…' }
      : state.status === 'error'
        ? { tone: 'bg-danger', label: 'API unreachable' }
        : state.report.database === 'connected'
          ? { tone: 'bg-positive', label: 'All systems operational' }
          : { tone: 'bg-warning', label: `Database ${state.report.database}` };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface/70 p-2 shadow-card md:flex-row md:items-center md:justify-between">
        <nav aria-label="Administration" className="no-scrollbar overflow-x-auto">
          <ul className="flex w-max gap-1">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  className={({ isActive }) =>
                    `flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                      isActive
                        ? 'bg-brand text-on-brand shadow-[inset_0_1px_0_0_rgb(255_255_255/0.16)]'
                        : 'text-muted hover:bg-subtle hover:text-ink'
                    }`
                  }
                >
                  <Icon name={link.icon} className="h-4 w-4" />
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <p
          role="status"
          className="flex items-center gap-2 px-3 pb-1 font-mono text-[0.6875rem] text-muted md:pb-0"
        >
          <span className="relative flex h-2 w-2">
            {state.status === 'success' && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-positive opacity-40 [animation-iteration-count:3]" />
            )}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${status.tone}`} />
          </span>
          {status.label}
          {state.status === 'success' && (
            <span className="hidden text-faint lg:inline">· {state.report.environment}</span>
          )}
        </p>
      </div>

      <Outlet />
    </div>
  );
}
