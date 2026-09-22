import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui/buttonStyles';
import { Icon } from '../components/ui/Icon';

/**
 * Shown when a signed-in account lacks the role a route needs.
 *
 * A navigation convenience only — the server refuses the same request on its
 * own authority, whatever the browser decides to render (docs/SECURITY.md §1).
 */
export function ForbiddenPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-warning-soft text-warning">
        <Icon name="shield" className="h-5 w-5" />
      </span>

      <div className="space-y-2">
        <p className="font-mono text-xs tracking-widest text-faint">403</p>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">Not allowed</h1>
        <p className="text-sm text-muted">
          Your account does not have permission to view this page. Reviewer and administrator areas
          are limited to those roles.
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/" className={buttonClass({ variant: 'primary', size: 'sm' })}>
          Back to home
        </Link>
        <Link
          to="/dashboard/articles"
          className={buttonClass({ variant: 'secondary', size: 'sm' })}
        >
          My articles
        </Link>
      </div>
    </div>
  );
}
