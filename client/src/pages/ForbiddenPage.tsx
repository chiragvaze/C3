import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui/buttonStyles';
import { StatusPage } from '../components/ui/StatusPage';

/**
 * Shown when a signed-in account lacks the role a route needs.
 *
 * A navigation convenience only — the server refuses the same request on its
 * own authority, whatever the browser decides to render (docs/SECURITY.md §1).
 */
export function ForbiddenPage() {
  return (
    <StatusPage
      code="403"
      title="Not allowed"
      actions={
        <>
          <Link to="/" className={buttonClass({ variant: 'primary', size: 'md' })}>
            Back to home
          </Link>
          <Link
            to="/dashboard/articles"
            className={buttonClass({ variant: 'secondary', size: 'md' })}
          >
            My articles
          </Link>
        </>
      }
    >
      Your account does not have permission to view this page. Reviewer and administrator areas are
      limited to those roles.
    </StatusPage>
  );
}
