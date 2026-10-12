import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { AuthUser } from '../features/auth/auth.types';
import { UserMenu } from './UserMenu';

vi.mock('../features/auth/useAuth', () => ({
  useAuth: () => ({ signOut: vi.fn() }),
}));

/**
 * The account menu declares `role="menu"`, which promises the menu-button
 * keyboard model: focus moves in on open, arrows move between items, Escape
 * returns focus to the trigger.
 */
const user = {
  id: 'u1',
  email: 'riya@college.test',
  role: 'STUDENT',
  accountStatus: 'ACTIVE',
  teacherApprovalStatus: 'NOT_REQUIRED',
  emailVerified: true,
  profile: {
    fullName: 'Riya Desai',
    username: 'riya',
    profilePhoto: null,
    collegeId: 'C1',
    department: 'Computer Engineering',
    year: 3,
    bio: null,
  },
} as unknown as AuthUser;

describe('UserMenu', () => {
  it('moves focus into the menu, follows the arrow keys, and Escape returns focus', async () => {
    const keyboard = userEvent.setup();
    render(
      <MemoryRouter>
        <UserMenu user={user} />
      </MemoryRouter>,
    );

    await keyboard.tab();
    const trigger = screen.getByRole('button', { name: /Account menu for riya/ });
    expect(trigger).toHaveFocus();

    await keyboard.keyboard('{Enter}');
    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveFocus();

    await keyboard.keyboard('{ArrowDown}');
    expect(items[1]).toHaveFocus();

    await keyboard.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: /Sign out/ })).toHaveFocus();

    await keyboard.keyboard('{ArrowDown}');
    expect(items[0]).toHaveFocus();

    await keyboard.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
