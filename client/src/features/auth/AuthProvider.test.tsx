import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as authApi from './auth.api';
import type { AuthUser } from './auth.types';
import { AuthProvider } from './AuthProvider';
import { useAuth } from './useAuth';
import { ApiRequestError } from '../../services/apiClient';

/**
 * "Signed in" must mean the same thing in the header as it does to the server.
 *
 * The production smoke test found the header showing a signed-in avatar while
 * every authenticated request failed with 401: the login response carried the
 * user, but the browser had refused to store the session cookie, and the
 * provider trusted the response body. `signIn` now confirms the session with
 * `/auth/me` — which only the cookie can satisfy — before reporting success.
 */

vi.mock('./auth.api', () => ({
  login: vi.fn(),
  logout: vi.fn(),
  fetchCurrentUser: vi.fn(),
}));

const api = vi.mocked(authApi);

const USER = { id: 'u1', email: 'writer@vcet.edu.in', role: 'STUDENT' } as unknown as AuthUser;

const UNAUTHENTICATED = new ApiRequestError(
  'AUTH_REQUIRED',
  'You must be signed in to do that.',
  401,
);

function Probe() {
  const { status, user, signIn } = useAuth();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <output data-testid="status">{status}</output>
      <output data-testid="user">{user?.email ?? 'none'}</output>
      {error && <p role="alert">{error}</p>}
      <button
        onClick={() => {
          signIn('writer@vcet.edu.in', 'irrelevant-in-a-mock', false).catch((reason: unknown) => {
            setError(reason instanceof Error ? reason.message : 'failed');
          });
        }}
      >
        Sign in
      </button>
    </div>
  );
}

async function renderAnonymous() {
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
  expect(await screen.findByText('anonymous')).toBeInTheDocument();
}

beforeEach(() => {
  vi.clearAllMocks();
  api.login.mockResolvedValue({ user: USER });
});

describe('AuthProvider.signIn', () => {
  it('reports signed in only after the server recognises the session', async () => {
    api.fetchCurrentUser
      .mockRejectedValueOnce(UNAUTHENTICATED) // initial hydration: no session yet
      .mockResolvedValueOnce({ user: USER }); // after login: the cookie came back
    await renderAnonymous();

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('authenticated')).toBeInTheDocument();
    expect(screen.getByTestId('user')).toHaveTextContent('writer@vcet.edu.in');
    expect(api.fetchCurrentUser).toHaveBeenCalledTimes(2);
  });

  it('stays signed out, with a clear reason, when the browser drops the session cookie', async () => {
    // The password is accepted, but `/auth/me` still sees no cookie — the exact
    // production failure (a cross-site API and a SameSite=Lax cookie).
    api.fetchCurrentUser.mockRejectedValue(UNAUTHENTICATED);
    await renderAnonymous();

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/did not keep the sign-in cookie/i);
    expect(screen.getByTestId('status')).toHaveTextContent('anonymous');
    expect(screen.getByTestId('user')).toHaveTextContent('none');
  });

  it('passes a wrong-password failure through unchanged', async () => {
    api.fetchCurrentUser.mockRejectedValue(UNAUTHENTICATED);
    api.login.mockRejectedValue(
      new ApiRequestError('AUTH_INVALID_CREDENTIALS', 'Incorrect email or password.', 401),
    );
    await renderAnonymous();

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.');
    expect(screen.getByTestId('status')).toHaveTextContent('anonymous');
  });
});
