import { NavLink, Outlet } from 'react-router-dom';
import { Icon } from '../components/ui/Icon';
import { useApiHealth } from '../hooks/useApiHealth';
import { ADMIN_LINKS, REVIEWER_LINKS } from './navigation';

/**
 * The administration console frame.
 *
 * A dark console in either theme — a deliberately different, developer-tool
 * treatment that marks "you are administering the platform". The frame
 * carries the `dark` class, so every component inside it (tables, cards,
 * charts, forms) uses the dark tokens without a second version of itself, and
 * `data-console` lets dialogs opened from here follow suit (see `Dialog`).
 * A sidebar on wide screens; a scrollable strip of the same links on a phone. Moving between publishing, analytics, moderation and users is one
 * click rather than a trip through the account menu, and a live readout of
 * the API and database comes from the public health endpoint. Purely
 * navigational: each page, and every request it makes, is authorised again on
 * the server (docs/SECURITY.md §1).
 */
export function AdminLayout() {
  const { state } = useApiHealth();
  const links = [...ADMIN_LINKS, ...REVIEWER_LINKS];

  const status =
    state.status === 'loading'
      ? { tone: 'bg-on-console-muted', label: 'Checking systems…' }
      : state.status === 'error'
        ? { tone: 'bg-danger', label: 'API unreachable' }
        : state.report.database === 'connected'
          ? { tone: 'bg-positive', label: 'All systems operational' }
          : { tone: 'bg-warning', label: `Database ${state.report.database}` };

  return (
    <div
      data-console
      className="dark -mx-4 grid grid-cols-1 gap-6 bg-canvas p-4 text-ink sm:mx-0 sm:rounded-2xl lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-8 lg:p-5"
    >
      <aside className="min-w-0 rounded-xl bg-console p-2 text-on-console lg:sticky lg:top-24 lg:self-start lg:p-3">
        <p className="hidden px-2.5 pt-1 pb-3 font-mono text-xs text-on-console-muted lg:block">
          C3 / admin console
        </p>

        <nav aria-label="Administration" className="no-scrollbar overflow-x-auto">
          <ul className="flex w-max gap-1 lg:w-auto lg:flex-col">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  className={({ isActive }) =>
                    `flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-console-accent pointer-coarse:h-11 ${
                      isActive
                        ? 'bg-brand text-on-brand'
                        : 'text-on-console-muted hover:bg-console-raised hover:text-on-console'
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
          className="mt-1 flex items-center gap-2 px-2.5 pt-2 pb-1 font-mono text-xs text-on-console-muted lg:mt-4 lg:border-t lg:border-console-raised lg:pt-4"
        >
          <span className={`inline-flex h-2 w-2 shrink-0 rounded-full ${status.tone}`} />
          <span className="min-w-0">
            {status.label}
            {state.status === 'success' && (
              <span className="hidden text-on-console-muted/80 lg:block">
                {state.report.environment}
              </span>
            )}
          </span>
        </p>
      </aside>

      <div className="min-w-0 py-1 lg:py-2 lg:pr-2">
        <Outlet />
      </div>
    </div>
  );
}
