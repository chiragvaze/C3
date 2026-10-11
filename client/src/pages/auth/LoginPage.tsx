import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/useAuth';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { AuthShell } from './AuthShell';
import { CheckboxField, FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { errors, capture, clear } = useFormErrors();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [pending, setPending] = useState(false);

  // `ProtectedRoute` records where the reader was heading before the redirect.
  const from = (location.state as { from?: string } | null)?.from;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    setPending(true);
    try {
      await signIn(email, password, rememberMe);
      void navigate(from ?? '/', { replace: true });
    } catch (error) {
      capture(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to Core Coding Club with your college email address."
      footer={
        <>
          <p>
            <Link to="/forgot-password" className="text-accent hover:underline">
              Forgot your password?
            </Link>
          </p>
          <p>
            New to Core Coding Club?{' '}
            <Link to="/register" className="font-medium text-accent hover:underline">
              Create an account
            </Link>
          </p>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.message && <Alert tone="error">{errors.message}</Alert>}

        <FormField
          id="email"
          label="College email"
          type="email"
          autoComplete="email"
          placeholder="you@vcet.edu.in"
          required
          value={email}
          error={errors.fields['email']}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />

        <FormField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          error={errors.fields['password']}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />

        <CheckboxField
          id="remember-me"
          label="Remember me on this device"
          checked={rememberMe}
          onChange={(event) => {
            setRememberMe(event.target.checked);
          }}
        />

        <SubmitButton pending={pending} pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
