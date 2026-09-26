import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as userAdminApi from '../../features/userAdmin/userAdmin.api';
import type { AdminUser } from '../../features/userAdmin/userAdmin.types';
import { AuthContext, type AuthContextValue } from '../../features/auth/AuthContext';
import type { AuthUser, UserRole } from '../../features/auth/auth.types';
import { ToastProvider } from '../../components/ui/toast/ToastProvider';
import { ProtectedRoute } from '../../routes/ProtectedRoute';
import { UserMenu } from '../../layouts/UserMenu';
import { ApiRequestError } from '../../services/apiClient';
import { UsersPage } from './UsersPage';

/**
 * Admin user management page (docs/API.md §13).
 *
 * The network module is mocked; the page, its dialogs, toasts, the route
 * guard and the user menu are real. These prove the UI side only — every
 * permission is enforced again by the server (userAdmin.test.ts).
 */

vi.mock('../../features/userAdmin/userAdmin.api', () => ({
  fetchAdminUsers: vi.fn(),
  setTeacherApproval: vi.fn(),
  setReviewer: vi.fn(),
  setAccountStatus: vi.fn(),
}));

const api = vi.mocked(userAdminApi);

function authUser(role: UserRole, id = 'me'): AuthUser {
  return {
    id,
    email: `${role.toLowerCase()}@vcet.edu.in`,
    role,
    accountStatus: 'ACTIVE',
    teacherApprovalStatus: 'NOT_APPLICABLE',
    emailVerified: true,
    profile: {
      fullName: `${role} Person`,
      username: role.toLowerCase(),
      profilePhoto: null,
      collegeId: 'X1',
      department: 'Computing',
      year: null,
      bio: null,
      socialLinks: {},
    },
    createdAt: '2026-09-01T00:00:00.000Z',
  } as AuthUser;
}

function adminUser(overrides: Partial<AdminUser> & { id: string; fullName: string }): AdminUser {
  const { fullName, ...rest } = overrides;
  return {
    email: `${fullName.toLowerCase().replace(/\s+/g, '.')}@vcet.edu.in`,
    role: 'STUDENT',
    accountStatus: 'ACTIVE',
    teacherApprovalStatus: 'NOT_APPLICABLE',
    emailVerified: true,
    profile: {
      fullName,
      username: fullName.toLowerCase().replace(/\s+/g, '.'),
      collegeId: 'C1',
      department: 'Computing',
      year: 2,
    },
    createdAt: '2026-09-20T00:00:00.000Z',
    lastLoginAt: null,
    archivedAt: null,
    ...rest,
  };
}

const PENDING_TEACHER = adminUser({
  id: 't1',
  fullName: 'Pending Teacher',
  role: 'TEACHER',
  teacherApprovalStatus: 'PENDING',
});
const UNVERIFIED_TEACHER = adminUser({
  id: 't2',
  fullName: 'Unverified Teacher',
  role: 'TEACHER',
  teacherApprovalStatus: 'PENDING',
  emailVerified: false,
});
const STUDENT = adminUser({ id: 's1', fullName: 'Plain Student' });
const REVIEWER = adminUser({ id: 'r1', fullName: 'Current Reviewer', role: 'REVIEWER' });
const ARCHIVED = adminUser({ id: 'a1', fullName: 'Archived Student', accountStatus: 'ARCHIVED' });
const REJECTED_TEACHER = adminUser({
  id: 't3',
  fullName: 'Rejected Teacher',
  role: 'TEACHER',
  teacherApprovalStatus: 'REJECTED',
});
const OTHER_ADMIN = adminUser({ id: 'ad2', fullName: 'Other Admin', role: 'ADMIN' });
const ME = adminUser({ id: 'me', fullName: 'Me Admin', role: 'ADMIN' });

const ALL = [
  PENDING_TEACHER,
  UNVERIFIED_TEACHER,
  REJECTED_TEACHER,
  STUDENT,
  REVIEWER,
  ARCHIVED,
  OTHER_ADMIN,
  ME,
];

function authValue(user: AuthUser | null): AuthContextValue {
  return {
    status: user ? 'authenticated' : 'anonymous',
    user,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refresh: vi.fn(),
  };
}

function renderPage(role: UserRole = 'ADMIN') {
  return render(
    <AuthContext.Provider value={authValue(authUser(role))}>
      <ToastProvider>
        <MemoryRouter>
          <UsersPage />
        </MemoryRouter>
      </ToastProvider>
    </AuthContext.Provider>,
  );
}

function row(name: string): HTMLElement {
  return screen.getByRole('listitem', { name });
}

async function openAllUsers(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    within(await screen.findByRole('navigation', { name: 'User views' })).getByRole('button', {
      name: 'All users',
    }),
  );
  await screen.findByRole('listitem', { name: 'Plain Student' });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchAdminUsers.mockResolvedValue({ users: ALL, total: ALL.length, page: 1, limit: 20 });
});

describe('UsersPage', () => {
  it('loads users with their role and status, defaulting to pending teachers', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'User management' })).toBeInTheDocument();
    expect(api.fetchAdminUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'TEACHER',
        teacherApprovalStatus: 'PENDING',
        accountStatus: 'ACTIVE',
      }),
      expect.any(AbortSignal),
    );

    const teacher = await screen.findByRole('listitem', { name: 'Pending Teacher' });
    expect(within(teacher).getByText('Teacher')).toBeInTheDocument();
    expect(within(teacher).getByText('Awaiting approval')).toBeInTheDocument();
    expect(within(row('Archived Student')).getByText('Archived')).toBeInTheDocument();
    expect(within(row('Current Reviewer')).getByText('Reviewer')).toBeInTheDocument();
    expect(within(row('Other Admin')).getByText('Admin')).toBeInTheDocument();
  });

  it('offers only the actions each account allows', async () => {
    renderPage();
    await screen.findByRole('listitem', { name: 'Pending Teacher' });

    expect(
      within(row('Pending Teacher')).getByRole('button', { name: 'Approve teacher' }),
    ).toBeInTheDocument();
    expect(
      within(row('Unverified Teacher')).queryByRole('button', { name: 'Approve teacher' }),
    ).toBeNull();
    expect(
      within(row('Unverified Teacher')).getByText(/once the email address is verified/),
    ).toBeInTheDocument();
    expect(
      within(row('Plain Student')).getByRole('button', { name: 'Make reviewer' }),
    ).toBeInTheDocument();
    expect(
      within(row('Current Reviewer')).getByRole('button', { name: 'Revoke reviewer' }),
    ).toBeInTheDocument();
    expect(
      within(row('Archived Student')).getByRole('button', { name: 'Restore account' }),
    ).toBeInTheDocument();

    // Administrators — another one, or the signed-in admin — have no controls.
    expect(within(row('Other Admin')).queryAllByRole('button')).toHaveLength(0);
    expect(within(row('Me Admin')).queryAllByRole('button')).toHaveLength(0);
    expect(within(row('Me Admin')).getByText(/This is your account/)).toBeInTheDocument();
  });

  it('approves a teacher, confirms it and reloads the list', async () => {
    const user = userEvent.setup();
    api.setTeacherApproval.mockResolvedValue({
      user: { ...PENDING_TEACHER, teacherApprovalStatus: 'APPROVED' },
      changed: true,
    });
    renderPage();

    await user.click(
      within(await screen.findByRole('listitem', { name: 'Pending Teacher' })).getByRole('button', {
        name: 'Approve teacher',
      }),
    );

    expect(api.setTeacherApproval).toHaveBeenCalledWith('t1', 'APPROVED');
    expect(await screen.findByText('Teacher approved — they can now sign in.')).toBeInTheDocument();
    await waitFor(() => {
      expect(api.fetchAdminUsers).toHaveBeenCalledTimes(2);
    });
  });

  it('offers a rejected teacher Reconsider & approve, and nothing else for the decision', async () => {
    renderPage();
    const rejected = await screen.findByRole('listitem', { name: 'Rejected Teacher' });

    expect(within(rejected).getByText('Rejected')).toBeInTheDocument();
    expect(
      within(rejected).getByRole('button', { name: 'Reconsider & approve' }),
    ).toBeInTheDocument();
    expect(within(rejected).queryByRole('button', { name: 'Approve teacher' })).toBeNull();
    expect(within(rejected).queryByRole('button', { name: 'Reject' })).toBeNull();
    // A rejected teacher is not an approved one, so no reviewer grant either.
    expect(within(rejected).queryByRole('button', { name: 'Make reviewer' })).toBeNull();
  });

  it('reconsiders a rejected teacher only after confirmation', async () => {
    const user = userEvent.setup();
    api.setTeacherApproval.mockResolvedValue({
      user: { ...REJECTED_TEACHER, teacherApprovalStatus: 'APPROVED' },
      changed: true,
    });
    renderPage();

    const rejected = await screen.findByRole('listitem', { name: 'Rejected Teacher' });
    await user.click(within(rejected).getByRole('button', { name: 'Reconsider & approve' }));

    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Approve this previously rejected teacher?'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/reverses the earlier rejection/)).toBeInTheDocument();
    expect(api.setTeacherApproval).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.setTeacherApproval).not.toHaveBeenCalled();

    await user.click(within(rejected).getByRole('button', { name: 'Reconsider & approve' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve teacher' }),
    );

    expect(api.setTeacherApproval).toHaveBeenCalledWith('t3', 'APPROVED');
    expect(
      await screen.findByText('Rejection reversed — the teacher is approved and can now sign in.'),
    ).toBeInTheDocument();
  });

  it("shows the server's refusal inside the reconsider dialog", async () => {
    const user = userEvent.setup();
    api.setTeacherApproval.mockRejectedValue(
      new ApiRequestError(
        'CONFLICT',
        'This teacher has not verified their email address yet.',
        409,
      ),
    );
    renderPage();

    const rejected = await screen.findByRole('listitem', { name: 'Rejected Teacher' });
    await user.click(within(rejected).getByRole('button', { name: 'Reconsider & approve' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve teacher' }),
    );

    expect(
      await within(screen.getByRole('dialog')).findByText(
        'This teacher has not verified their email address yet.',
      ),
    ).toBeInTheDocument();
  });

  it('asks before rejecting a teacher', async () => {
    const user = userEvent.setup();
    api.setTeacherApproval.mockResolvedValue({ user: PENDING_TEACHER, changed: true });
    renderPage();

    await user.click(
      within(await screen.findByRole('listitem', { name: 'Pending Teacher' })).getByRole('button', {
        name: 'Reject',
      }),
    );
    expect(api.setTeacherApproval).not.toHaveBeenCalled();
    expect(
      screen.getByText(/can reconsider and approve the registration later/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reject registration' }));
    expect(api.setTeacherApproval).toHaveBeenCalledWith('t1', 'REJECTED');
  });

  it('grants reviewer immediately and revokes only after confirmation', async () => {
    const user = userEvent.setup();
    api.setReviewer.mockResolvedValue({ user: STUDENT, changed: true });
    renderPage();
    await openAllUsers(user);

    await user.click(within(row('Plain Student')).getByRole('button', { name: 'Make reviewer' }));
    expect(api.setReviewer).toHaveBeenCalledWith('s1', true);
    expect(await screen.findByText('Reviewer access granted.')).toBeInTheDocument();

    await user.click(
      within(row('Current Reviewer')).getByRole('button', { name: 'Revoke reviewer' }),
    );
    expect(api.setReviewer).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/return to their student role/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Revoke reviewer' }));
    expect(api.setReviewer).toHaveBeenLastCalledWith('r1', false);
    expect(await screen.findByText('Reviewer access revoked.')).toBeInTheDocument();
  });

  it('archives only after confirmation, and restores directly', async () => {
    const user = userEvent.setup();
    api.setAccountStatus.mockResolvedValue({ user: STUDENT, changed: true });
    renderPage();
    await openAllUsers(user);

    await user.click(within(row('Plain Student')).getByRole('button', { name: 'Archive' }));
    expect(api.setAccountStatus).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Archive account' }));
    expect(api.setAccountStatus).toHaveBeenCalledWith('s1', 'ARCHIVED');
    expect(
      await screen.findByText('Account archived — it can no longer sign in.'),
    ).toBeInTheDocument();

    await user.click(
      within(row('Archived Student')).getByRole('button', { name: 'Restore account' }),
    );
    expect(api.setAccountStatus).toHaveBeenLastCalledWith('a1', 'ACTIVE');
  });

  it("shows the server's reason when an action is refused", async () => {
    const user = userEvent.setup();
    api.setTeacherApproval.mockRejectedValue(
      new ApiRequestError(
        'CONFLICT',
        'This teacher has not verified their email address yet.',
        409,
      ),
    );
    renderPage();

    await user.click(
      within(await screen.findByRole('listitem', { name: 'Pending Teacher' })).getByRole('button', {
        name: 'Approve teacher',
      }),
    );

    expect(
      await screen.findByText('This teacher has not verified their email address yet.'),
    ).toBeInTheDocument();
  });

  it('keeps a refused confirmation open with the reason inside the dialog', async () => {
    const user = userEvent.setup();
    api.setAccountStatus.mockRejectedValue(
      new ApiRequestError(
        'FORBIDDEN',
        'Administrator accounts cannot be changed from user management.',
        403,
      ),
    );
    renderPage();
    await openAllUsers(user);

    await user.click(within(row('Plain Student')).getByRole('button', { name: 'Archive' }));
    await user.click(screen.getByRole('button', { name: 'Archive account' }));

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'Administrator accounts cannot be changed from user management.',
      ),
    ).toBeInTheDocument();
  });

  it('shows an error state when the list cannot load, and retries', async () => {
    const user = userEvent.setup();
    api.fetchAdminUsers.mockRejectedValueOnce(
      new ApiRequestError('FORBIDDEN', 'You do not have permission to perform this action.', 403),
    );
    renderPage();

    expect(await screen.findByText('Could not load users')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('listitem', { name: 'Pending Teacher' })).toBeInTheDocument();
  });

  it('searches and switches views through the server query', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('listitem', { name: 'Pending Teacher' });

    await user.type(screen.getByLabelText('Search by name, username or email'), 'asha');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      expect(api.fetchAdminUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'asha', page: 1 }),
        expect.any(AbortSignal),
      );
    });

    await user.click(
      within(screen.getByRole('navigation', { name: 'User views' })).getByRole('button', {
        name: 'Archived',
      }),
    );
    await waitFor(() => {
      expect(api.fetchAdminUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({ accountStatus: 'ARCHIVED' }),
        expect.any(AbortSignal),
      );
    });
  });
});

describe('access for non-admins', () => {
  function renderRoute(role: UserRole) {
    return render(
      <AuthContext.Provider value={authValue(authUser(role))}>
        <ToastProvider>
          <MemoryRouter initialEntries={['/admin/users']}>
            <Routes>
              <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                <Route path="/admin/users" element={<UsersPage />} />
              </Route>
              <Route path="/forbidden" element={<p>Forbidden page</p>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </AuthContext.Provider>,
    );
  }

  it.each<UserRole>(['STUDENT', 'TEACHER', 'REVIEWER'])(
    'sends a %s to the forbidden page and never loads the users',
    async (role) => {
      renderRoute(role);

      expect(await screen.findByText('Forbidden page')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'User management' })).toBeNull();
      expect(api.fetchAdminUsers).not.toHaveBeenCalled();
    },
  );

  it('renders the page for an admin', async () => {
    renderRoute('ADMIN');
    expect(await screen.findByRole('heading', { name: 'User management' })).toBeInTheDocument();
  });

  function renderMenu(role: UserRole, children?: ReactNode) {
    const user = authUser(role);
    return render(
      <AuthContext.Provider value={authValue(user)}>
        <MemoryRouter>
          <UserMenu user={user} />
          {children}
        </MemoryRouter>
      </AuthContext.Provider>,
    );
  }

  it('lists User management in the menu for an admin only', async () => {
    const user = userEvent.setup();

    const { unmount } = renderMenu('ADMIN');
    await user.click(screen.getByRole('button', { name: /Account menu/ }));
    expect(screen.getByRole('menuitem', { name: /User management/ })).toBeInTheDocument();
    unmount();

    for (const role of ['STUDENT', 'TEACHER', 'REVIEWER'] as const) {
      const view = renderMenu(role);
      await user.click(screen.getByRole('button', { name: /Account menu/ }));
      expect(screen.queryByText('User management')).toBeNull();
      view.unmount();
    }
  });
});
