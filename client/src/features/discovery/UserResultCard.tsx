import { Link } from 'react-router-dom';
import { StatusPill } from '../../components/ui/StatusPill';
import type { UserSearchResult } from './discovery.types';

/** A person found by `GET /api/users/search` — never shows an email. */
export function UserResultCard({ user }: { user: UserSearchResult }) {
  return (
    <Link
      to={`/u/${encodeURIComponent(user.username)}`}
      className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-2 hover:bg-slate-50"
    >
      {user.profilePhoto ? (
        <img src={user.profilePhoto} alt="" className="h-9 w-9 rounded-full object-cover" />
      ) : (
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-sm font-medium text-slate-600">
          {user.fullName.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium text-slate-900">{user.fullName}</span>
          {user.isFormerMember && <StatusPill tone="neutral">Former member</StatusPill>}
        </span>
        <span className="block truncate text-sm text-slate-500">@{user.username}</span>
      </span>
    </Link>
  );
}
