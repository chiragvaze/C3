import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as authApi from '../../features/auth/auth.api';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const { errors, capture, clear } = useFormErrors();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mismatch, setMismatch] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    setMismatch(undefined);

    if (password !== confirmPassword) {
      setMismatch('Passwords do not match.');
      return;
    }
    if (!token) return;

    setPending(true);
    try {
      const result = await authApi.resetPassword(token, password);
      setDoneMessage(result.message);
    } catch (error) {
      capture(error);
    } finally {
      setPending(false);
    }
  }

  if (!token) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
        <Alert tone="error">
          This page needs a reset link. Open the link from your college email.
        </Alert>
        <p className="text-sm text-slate-600">
          <Link to="/forgot-password" className="underline hover:text-slate-900">
            Request a new link
          </Link>
        </p>
      </div>
    );
  }

  if (doneMessage) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Password updated</h1>
        <Alert tone="success">{doneMessage}</Alert>
        <Link
          to="/login"
          className="inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Continue to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
        <p className="text-sm text-slate-600">Reset links expire and can be used only once.</p>
      </header>

      {errors.message && <Alert tone="error">{errors.message}</Alert>}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField
          id="password"
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          hint="At least 12 characters, including upper case, lower case and a number."
          error={errors.fields['password']}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />

        <FormField
          id="confirmPassword"
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          value={confirmPassword}
          error={mismatch}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
          }}
        />

        <SubmitButton pending={pending} pendingLabel="Updating…">
          Update password
        </SubmitButton>
      </form>
    </div>
  );
}
