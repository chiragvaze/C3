import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/useAuth';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { errors, capture, clear } = useFormErrors();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    setPending(true);
    try {
      await signIn(email, password, rememberMe);
      void navigate('/', { replace: true });
    } catch (error) {
      capture(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in to CCC</h1>
        <p className="text-sm text-slate-600">Use your college email address.</p>
      </header>

      {errors.message && <Alert tone="error">{errors.message}</Alert>}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField
          id="email"
          label="College email"
          type="email"
          autoComplete="email"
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

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => {
              setRememberMe(event.target.checked);
            }}
            className="rounded border-slate-300"
          />
          Remember me on this device
        </label>

        <SubmitButton pending={pending} pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>

      <div className="space-y-2 text-sm text-slate-600">
        <p>
          <Link to="/forgot-password" className="underline hover:text-slate-900">
            Forgot your password?
          </Link>
        </p>
        <p>
          New to CCC?{' '}
          <Link to="/register" className="underline hover:text-slate-900">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
