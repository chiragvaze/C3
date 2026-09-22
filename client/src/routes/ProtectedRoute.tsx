import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { ListSkeleton, Skeleton } from '../components/ui/Skeleton';
import type { UserRole } from '../features/auth/auth.types';

interface ProtectedRouteProps {
  /** When set, the signed-in user must hold one of these roles. */
  allowedRoles?: readonly UserRole[];
}

/**
 * Route guard for authenticated areas.
 *
 * This is a navigation convenience only. It is **not** a security control —
 * every protected resource is authorised again on the server, because anything
 * decided in the browser can be bypassed (docs/SECURITY.md §1).
 */
export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    // A skeleton rather than a line of text: the page that follows is a
    // heading over content, and this keeps that shape while the session
    // resolves (docs/UI-UX.md §12).
    return (
      <div className="space-y-6" aria-busy="true">
        <span className="sr-only" role="status">
          Checking your session…
        </span>
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <ListSkeleton rows={2} />
      </div>
    );
  }

  if (status === 'anonymous' || !user) {
    // Remember where they were heading so sign-in can return them there.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/forbidden" replace />;
  }

  return <Outlet />;
}
