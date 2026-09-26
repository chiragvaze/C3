import { useCallback, useEffect, useState, type FormEvent } from 'react';
import * as userAdminApi from '../../features/userAdmin/userAdmin.api';
import type { AdminUser, AdminUserQuery } from '../../features/userAdmin/userAdmin.types';
import type { UserRole } from '../../features/auth/auth.types';
import { useAuth } from '../../features/auth/useAuth';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { FormField } from '../../components/ui/FormField';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pagination } from '../../components/ui/Pagination';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/toast/useToast';

/**
 * Admin user management (docs/API.md §13, docs/PRD.md §6.4).
 *
 * Approve or reject teacher registrations, grant or revoke Reviewer, and
 * archive or restore accounts. The page only offers the actions an account's
 * state allows; the server decides every one of them again, and refuses any
 * change to an administrator or to the signed-in admin's own account.
 */

type View = 'pendingTeachers' | 'all' | 'reviewers' | 'archived';

const VIEWS = [
  { value: 'pendingTeachers' as const, label: 'Pending teachers' },
  { value: 'all' as const, label: 'All users' },
  { value: 'reviewers' as const, label: 'Reviewers' },
  { value: 'archived' as const, label: 'Archived' },
];

const VIEW_QUERY: Record<View, AdminUserQuery> = {
  pendingTeachers: { role: 'TEACHER', teacherApprovalStatus: 'PENDING', accountStatus: 'ACTIVE' },
  all: {},
  reviewers: { role: 'REVIEWER' },
  archived: { accountStatus: 'ARCHIVED' },
};

const PAGE_SIZE = 20;

const ROLE_LABEL: Record<UserRole, string> = {
  STUDENT: 'Student',
  TEACHER: 'Teacher',
  REVIEWER: 'Reviewer',
  ADMIN: 'Admin',
};

const ROLE_TONE: Record<UserRole, BadgeTone> = {
  STUDENT: 'neutral',
  TEACHER: 'neutral',
  REVIEWER: 'accent',
  ADMIN: 'highlight',
};

type Action =
  'approve' | 'reject' | 'reconsider' | 'grantReviewer' | 'revokeReviewer' | 'archive' | 'restore';

/** High-impact actions ask first (docs/UI-UX.md §12). */
const NEEDS_CONFIRMATION: ReadonlySet<Action> = new Set([
  'reject',
  'reconsider',
  'revokeReviewer',
  'archive',
]);

const SUCCESS_MESSAGE: Record<Action, string> = {
  approve: 'Teacher approved — they can now sign in.',
  reconsider: 'Rejection reversed — the teacher is approved and can now sign in.',
  reject: 'Teacher registration rejected.',
  grantReviewer: 'Reviewer access granted.',
  revokeReviewer: 'Reviewer access revoked.',
  archive: 'Account archived — it can no longer sign in.',
  restore: 'Account restored — it can sign in again.',
};

function runAction(user: AdminUser, action: Action) {
  switch (action) {
    case 'approve':
    case 'reconsider':
      return userAdminApi.setTeacherApproval(user.id, 'APPROVED');
    case 'reject':
      return userAdminApi.setTeacherApproval(user.id, 'REJECTED');
    case 'grantReviewer':
      return userAdminApi.setReviewer(user.id, true);
    case 'revokeReviewer':
      return userAdminApi.setReviewer(user.id, false);
    case 'archive':
      return userAdminApi.setAccountStatus(user.id, 'ARCHIVED');
    case 'restore':
      return userAdminApi.setAccountStatus(user.id, 'ACTIVE');
  }
}

type ConfirmableAction = 'reject' | 'reconsider' | 'revokeReviewer' | 'archive';

const CONFIRM_COPY: Record<
  ConfirmableAction,
  {
    title: string;
    confirmLabel: string;
    tone: 'default' | 'danger';
    detail: (user: AdminUser) => string;
  }
> = {
  archive: {
    title: 'Archive this account?',
    confirmLabel: 'Archive account',
    tone: 'danger',
    detail: () =>
      'They are signed out everywhere and cannot sign in until an administrator restores the account. Their published articles stay in the archive under a Former Member profile.',
  },
  reject: {
    title: 'Reject this teacher registration?',
    confirmLabel: 'Reject registration',
    tone: 'danger',
    detail: () =>
      'They will not be able to sign in. An administrator can reconsider and approve the registration later.',
  },
  reconsider: {
    title: 'Approve this previously rejected teacher?',
    confirmLabel: 'Approve teacher',
    tone: 'default',
    detail: () =>
      'This reverses the earlier rejection: they can sign in immediately as a teacher. The change is recorded in the audit log.',
  },
  revokeReviewer: {
    title: 'Revoke reviewer access?',
    confirmLabel: 'Revoke reviewer',
    tone: 'danger',
    detail: (user) =>
      `They return to their ${user.teacherApprovalStatus === 'NOT_APPLICABLE' ? 'student' : 'teacher'} role and lose access to the review queue. A review they currently hold stays locked until it times out or an administrator reassigns it.`,
  },
};

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; users: AdminUser[]; total: number }
  | { status: 'error'; message: string };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function UsersPage() {
  const toast = useToast();
  const { user: me } = useAuth();
  const [view, setView] = useState<View>('pendingTeachers');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    user: AdminUser;
    action: ConfirmableAction;
  } | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    userAdminApi
      .fetchAdminUsers(
        { ...VIEW_QUERY[view], ...(search ? { q: search } : {}), page, limit: PAGE_SIZE },
        controller.signal,
      )
      .then((result) => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', users: result.users, total: result.total });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof ApiRequestError ? error.message : 'Could not load users.',
        });
      });

    return () => {
      controller.abort();
    };
  }, [view, search, page, reloadToken]);

  const perform = useCallback(
    async (user: AdminUser, action: Action, fromDialog: boolean) => {
      setBusyId(user.id);
      setActionError(null);
      setConfirmError(null);

      try {
        const result = await runAction(user, action);
        setConfirming(null);
        toast.show(result.changed ? SUCCESS_MESSAGE[action] : 'No change — already done.', {
          tone: 'success',
        });
        setReloadToken((token) => token + 1);
      } catch (error) {
        const message =
          error instanceof ApiRequestError ? error.message : 'That change could not be made.';
        if (fromDialog) setConfirmError(message);
        else setActionError(message);
      } finally {
        setBusyId(null);
      }
    },
    [toast],
  );

  function requestAction(user: AdminUser, action: Action) {
    if (NEEDS_CONFIRMATION.has(action)) {
      setConfirmError(null);
      setConfirming({ user, action: action as ConfirmableAction });
      return;
    }
    void perform(user, action, false);
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  const totalPages = state.status === 'ready' ? Math.ceil(state.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Administration"
        title="User management"
        description="Approve teacher registrations, grant or revoke Reviewer access, and archive or restore accounts."
      />

      <div className="space-y-4">
        <Tabs
          label="User views"
          items={VIEWS}
          value={view}
          onChange={(next) => {
            setView(next);
            setPage(1);
          }}
        />

        <form onSubmit={submitSearch} className="flex flex-wrap items-end gap-2" role="search">
          <div className="min-w-64 flex-1">
            <FormField
              id="user-search"
              label="Search by name, username or email"
              value={searchInput}
              maxLength={100}
              onChange={(event) => {
                setSearchInput(event.target.value);
              }}
            />
          </div>
          <Button type="submit" variant="secondary" icon="search">
            Search
          </Button>
          {search && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSearchInput('');
                setSearch('');
                setPage(1);
              }}
            >
              Clear
            </Button>
          )}
        </form>
      </div>

      {actionError && <Alert tone="error">{actionError}</Alert>}

      {state.status === 'loading' && (
        <div aria-busy="true">
          <span className="sr-only" role="status">
            Loading users…
          </span>
          <ListSkeleton rows={3} />
        </div>
      )}

      {state.status === 'error' && (
        <ErrorState
          title="Could not load users"
          message={state.message}
          onRetry={() => {
            setState({ status: 'loading' });
            setReloadToken((token) => token + 1);
          }}
        />
      )}

      {state.status === 'ready' && state.users.length === 0 && (
        <EmptyState
          icon={view === 'pendingTeachers' ? 'check' : 'users'}
          title={view === 'pendingTeachers' ? 'No teachers waiting' : 'No users found'}
          description={
            view === 'pendingTeachers'
              ? 'New teacher registrations wait here for approval once they have verified their email.'
              : 'No accounts match this view or search.'
          }
        />
      )}

      {state.status === 'ready' && state.users.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {state.users.map((user) => (
            <UserRow
              key={user.id}
              user={user}
              isSelf={me?.id === user.id}
              busy={busyId === user.id}
              onAction={(action) => {
                requestAction(user, action);
              }}
            />
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          onChange={setPage}
          label="Users pagination"
        />
      )}

      {confirming && (
        <ConfirmDialog
          title={CONFIRM_COPY[confirming.action].title}
          description={`${confirming.user.profile.fullName} (@${confirming.user.profile.username})`}
          detail={<p>{CONFIRM_COPY[confirming.action].detail(confirming.user)}</p>}
          confirmLabel={CONFIRM_COPY[confirming.action].confirmLabel}
          tone={CONFIRM_COPY[confirming.action].tone}
          pending={busyId === confirming.user.id}
          error={confirmError}
          onConfirm={() => void perform(confirming.user, confirming.action, true)}
          onCancel={() => {
            setConfirming(null);
          }}
        />
      )}
    </div>
  );
}

interface UserRowProps {
  user: AdminUser;
  isSelf: boolean;
  busy: boolean;
  onAction: (action: Action) => void;
}

function UserRow({ user, isSelf, busy, onAction }: UserRowProps) {
  const archived = user.accountStatus === 'ARCHIVED';
  const pendingTeacher = user.teacherApprovalStatus === 'PENDING';
  const canBeReviewer =
    user.emailVerified &&
    (user.role === 'STUDENT' ||
      (user.role === 'TEACHER' && user.teacherApprovalStatus === 'APPROVED'));
  // Administrators — including the signed-in one — are not managed here.
  const managed = user.role !== 'ADMIN' && !isSelf;

  return (
    <li className="space-y-3 p-4" aria-label={user.profile.fullName}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium text-ink">
            {user.profile.fullName}{' '}
            <span className="font-normal text-muted">@{user.profile.username}</span>
          </p>
          <p className="truncate text-sm text-muted">{user.email}</p>
          <p className="text-xs text-faint">
            {user.profile.department} · ID {user.profile.collegeId} · Joined{' '}
            {formatDate(user.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={ROLE_TONE[user.role]}>{ROLE_LABEL[user.role]}</Badge>
          {archived && <Badge tone="negative">Archived</Badge>}
          {pendingTeacher && <Badge tone="warning">Awaiting approval</Badge>}
          {user.teacherApprovalStatus === 'REJECTED' && <Badge tone="neutral">Rejected</Badge>}
          {!user.emailVerified && <Badge tone="neutral">Email unverified</Badge>}
        </div>
      </div>

      {!managed && (
        <p className="text-xs text-faint">
          {isSelf
            ? 'This is your account. It cannot be changed from here.'
            : 'Administrator accounts cannot be changed from here.'}
        </p>
      )}

      {managed && (
        <div className="flex flex-wrap gap-2">
          {archived ? (
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              pending={busy}
              onClick={() => {
                onAction('restore');
              }}
            >
              Restore account
            </Button>
          ) : (
            <>
              {pendingTeacher && user.emailVerified && (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    icon="check"
                    pending={busy}
                    onClick={() => {
                      onAction('approve');
                    }}
                  >
                    Approve teacher
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="close"
                    disabled={busy}
                    onClick={() => {
                      onAction('reject');
                    }}
                  >
                    Reject
                  </Button>
                </>
              )}
              {pendingTeacher && !user.emailVerified && (
                <p className="self-center text-xs text-faint">
                  Can be approved once the email address is verified.
                </p>
              )}
              {user.role === 'TEACHER' &&
                user.teacherApprovalStatus === 'REJECTED' &&
                user.emailVerified && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="refresh"
                    pending={busy}
                    onClick={() => {
                      onAction('reconsider');
                    }}
                  >
                    Reconsider &amp; approve
                  </Button>
                )}

              {user.role === 'REVIEWER' && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="shield"
                  disabled={busy}
                  onClick={() => {
                    onAction('revokeReviewer');
                  }}
                >
                  Revoke reviewer
                </Button>
              )}
              {user.role !== 'REVIEWER' && canBeReviewer && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="shield"
                  pending={busy}
                  onClick={() => {
                    onAction('grantReviewer');
                  }}
                >
                  Make reviewer
                </Button>
              )}

              <Button
                size="sm"
                variant="danger"
                icon="archive"
                disabled={busy}
                onClick={() => {
                  onAction('archive');
                }}
              >
                Archive
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
