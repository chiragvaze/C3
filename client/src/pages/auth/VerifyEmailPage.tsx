import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as authApi from '../../features/auth/auth.api';
import { ApiRequestError } from '../../services/apiClient';
import { Alert } from '../../components/ui/Alert';
import { AuthShell } from './AuthShell';
import { buttonClass } from '../../components/ui/buttonStyles';
import { Spinner } from '../../components/ui/Spinner';

type VerifyState =
  | { status: 'idle' }
  | { status: 'verifying' }
  | { status: 'verified'; message: string; canLogIn: boolean }
  | { status: 'failed'; message: string };

/**
 * Target of the link in the verification email.
 *
 * The email links here rather than straight at the API because `docs/API.md`
 * defines verification as `POST /api/auth/verify-email`; this page turns the
 * emailed GET into that POST.
 */
export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [state, setState] = useState<VerifyState>(
    token ? { status: 'verifying' } : { status: 'idle' },
  );

  /**
   * The token is single-use, so the request must fire exactly once per token.
   *
   * A plain `cancelled` flag is not enough: React StrictMode runs effects twice
   * in development, and the second run would spend the token the first run had
   * already consumed, reporting a false "invalid link" for a verification that
   * actually succeeded. The same applies to any remount or double-invoke.
   */
  const attemptedToken = useRef<string | null>(null);

  useEffect(() => {
    if (!token || attemptedToken.current === token) return;
    attemptedToken.current = token;

    authApi
      .verifyEmail(token)
      .then((result) => {
        setState({ status: 'verified', message: result.message, canLogIn: result.canLogIn });
      })
      .catch((error: unknown) => {
        setState({
          status: 'failed',
          message:
            error instanceof ApiRequestError
              ? error.message
              : 'We could not verify your email address.',
        });
      });
  }, [token]);

  return (
    <AuthShell title="Email verification">
      <div className="space-y-4">
        {state.status === 'idle' && (
          <Alert tone="error">
            This page needs a verification link. Open the link from your college email.
          </Alert>
        )}

        {state.status === 'verifying' && (
          <p className="flex items-center gap-2 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4" />
            Verifying your email address…
          </p>
        )}

        {state.status === 'verified' && (
          <>
            <Alert tone="success">{state.message}</Alert>
            {state.canLogIn && (
              <Link to="/login" className={buttonClass({ variant: 'primary', size: 'md' })}>
                Continue to sign in
              </Link>
            )}
          </>
        )}

        {state.status === 'failed' && (
          <>
            <Alert tone="error">{state.message}</Alert>
            <p className="text-sm text-muted">
              Verification links expire and can only be used once.{' '}
              <Link to="/register" className="text-accent hover:underline">
                Register again
              </Link>{' '}
              if you need a new one.
            </p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
