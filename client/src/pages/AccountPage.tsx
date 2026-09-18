import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';

/**
 * Minimal authenticated page proving the protected-route foundation works.
 *
 * Profile viewing and editing are Phase 2; this only echoes the session that
 * `GET /api/auth/me` returned.
 */
export function AccountPage() {
  const { user } = useAuth();
  if (!user) return null;

  const rows: Array<[string, string]> = [
    ['Name', user.profile.fullName],
    ['Username', user.profile.username],
    ['Email', user.email],
    ['Role', user.role],
    ['Department', user.profile.department],
    ['Year', user.profile.year === null ? '—' : String(user.profile.year)],
  ];

  return (
    <div className="max-w-xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Your account</h1>
        <p className="text-sm text-slate-600">
          Only you can see this page. Your email is never shown publicly.{' '}
          <Link to="/settings/profile" className="underline hover:text-slate-900">
            Edit your profile
          </Link>
          .
        </p>
      </header>

      <dl className="divide-y divide-slate-200 rounded-lg border border-slate-200">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-4 px-4 py-3 text-sm">
            <dt className="w-32 shrink-0 text-slate-500">{label}</dt>
            <dd className="text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
