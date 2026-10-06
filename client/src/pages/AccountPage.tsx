import { Link } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { buttonClass } from '../components/ui/buttonStyles';
import { Icon } from '../components/ui/Icon';

/**
 * The signed-in reader's own account details.
 *
 * Private by definition: this is the one screen that shows the account's
 * email, and it is never part of any public payload (docs/SECURITY.md §19).
 */
export function AccountPage() {
  const { user } = useAuth();
  if (!user) return null;

  const rows: Array<[string, string]> = [
    ['Name', user.profile.fullName],
    ['Username', `@${user.profile.username}`],
    ['Email', user.email],
    ['College ID', user.profile.collegeId],
    ['Department', user.profile.department],
    ['Year', user.profile.year === null ? '—' : String(user.profile.year)],
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <PageHeader
        title="Your account"
        description="Only you can see this page. Your email is never shown publicly."
        actions={
          <Link
            to="/settings/profile"
            className={buttonClass({ variant: 'secondary', size: 'sm' })}
          >
            <Icon name="edit" className="h-3.5 w-3.5" />
            Edit profile
          </Link>
        }
      />

      <Card padding="lg" className="space-y-6">
        <div className="flex items-center gap-4">
          <Avatar name={user.profile.fullName} src={user.profile.profilePhoto} size="lg" />
          <div className="min-w-0 space-y-1">
            <p className="truncate font-display text-xl font-semibold text-ink">
              {user.profile.fullName}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">{user.role.toLowerCase()}</Badge>
              {user.teacherApprovalStatus === 'PENDING' && (
                <Badge tone="warning">Awaiting approval</Badge>
              )}
              {user.accountStatus === 'ARCHIVED' && <Badge tone="neutral">Archived</Badge>}
            </div>
          </div>
        </div>

        <dl className="divide-y divide-line border-t border-line">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-4 py-3 text-sm">
              <dt className="w-32 shrink-0 text-muted">{label}</dt>
              <dd className="min-w-0 break-words text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <p className="text-center text-sm text-muted">
        Your public profile is at{' '}
        <Link
          to={`/u/${encodeURIComponent(user.profile.username)}`}
          className="font-medium text-accent hover:underline"
        >
          /u/{user.profile.username}
        </Link>
      </p>
    </div>
  );
}
