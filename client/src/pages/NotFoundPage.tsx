import { Link } from 'react-router-dom';
import { buttonClass } from '../components/ui/buttonStyles';
import { Icon } from '../components/ui/Icon';

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-subtle text-faint">
        <Icon name="compass" className="h-5 w-5" />
      </span>

      <div className="space-y-2">
        <p className="font-mono text-xs tracking-widest text-faint">404</p>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-ink">
          Page not found
        </h1>
        <p className="text-sm text-muted">
          The page you are looking for does not exist or has moved.
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/" className={buttonClass({ variant: 'primary', size: 'sm' })}>
          Back to home
        </Link>
        <Link to="/explore" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
          Explore articles
        </Link>
      </div>
    </div>
  );
}
