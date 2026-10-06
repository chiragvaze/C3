import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui/buttonStyles';
import { Icon } from '../components/ui/Icon';
import { StatusPage } from '../components/ui/StatusPage';

export function NotFoundPage() {
  return (
    <StatusPage
      code="404"
      title="Page not found"
      actions={
        <>
          <Link to="/" className={buttonClass({ variant: 'primary', size: 'md' })}>
            Back to home
          </Link>
          <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'md' })}>
            <Icon name="compass" className="h-4 w-4" />
            Explore articles
          </Link>
        </>
      }
    >
      The page you are looking for does not exist or has moved. Published articles stay in the
      archive — try searching for it.
    </StatusPage>
  );
}
