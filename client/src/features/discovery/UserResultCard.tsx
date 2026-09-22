import { Link } from 'react-router-dom';
import { Avatar } from '../../components/ui/Avatar';
import { Badge } from '../../components/ui/Badge';
import type { UserSearchResult } from './discovery.types';

/** A person found by `GET /api/users/search` — never shows an email. */
export function UserResultCard({ user }: { user: UserSearchResult }) {
  return (
    <Link
      to={`/u/${encodeURIComponent(user.username)}`}
      className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 transition-colors hover:border-line-strong hover:bg-subtle/60"
    >
      <Avatar name={user.fullName} src={user.profilePhoto} size="md" />

      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-ink">{user.fullName}</span>
          {user.isFormerMember && <Badge tone="neutral">Former member</Badge>}
        </span>
        <span className="block truncate text-xs text-muted">@{user.username}</span>
      </span>
    </Link>
  );
}
