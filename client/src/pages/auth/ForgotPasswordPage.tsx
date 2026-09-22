import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import * as authApi from '../../features/auth/auth.api';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';
import { AuthShell } from './AuthShell';

export function ForgotPasswordPage() {
  const { errors, capture, clear } = useFormErrors();
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    setPending(true);
    try {
      const result = await authApi.forgotPassword(email);
      // Deliberately the same message whether or not an account exists.
      setSentMessage(result.message);
    } catch (error) {
      capture(error);
    } finally {
      setPending(false);
    }
  }

  if (sentMessage) {
    return (
      <AuthShell
        title="Check your email"
        description="If that address belongs to an account, a reset link is on its way."
        footer={
          <p>
            <Link to="/login" className="text-accent hover:underline">
              Back to sign in
            </Link>
          </p>
        }
      >
        <Alert tone="success">{sentMessage}</Alert>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Reset your password"
      description="Enter your college email and we will send you a reset link."
      footer={
        <p>
          <Link to="/login" className="text-accent hover:underline">
            Back to sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.message && <Alert tone="error">{errors.message}</Alert>}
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

        <SubmitButton pending={pending} pendingLabel="Sending…">
          Send reset link
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
