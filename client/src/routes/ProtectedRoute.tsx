import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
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
    return (
      <p className="text-sm text-slate-500" role="status">
        Checking your session…
      </p>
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
