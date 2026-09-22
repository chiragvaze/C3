import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as authApi from '../../features/auth/auth.api';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';
import { AuthShell } from './AuthShell';
import { buttonClass } from '../../components/ui/buttonStyles';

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
      <AuthShell
        title="Reset your password"
        footer={
          <p>
            <Link to="/forgot-password" className="text-accent hover:underline">
              Request a new link
            </Link>
          </p>
        }
      >
        <Alert tone="error">
          This page needs a reset link. Open the link from your college email.
        </Alert>
      </AuthShell>
    );
  }

  if (doneMessage) {
    return (
      <AuthShell title="Password updated">
        <div className="space-y-4">
          <Alert tone="success">{doneMessage}</Alert>
          <Link to="/login" className={buttonClass({ variant: 'primary', size: 'md' })}>
            Continue to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choose a new password"
      description="Reset links expire and can be used only once."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.message && <Alert tone="error">{errors.message}</Alert>}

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
    </AuthShell>
  );
}
