import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import * as authApi from '../../features/auth/auth.api';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';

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
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Check your email</h1>
        <Alert tone="success">{sentMessage}</Alert>
        <p className="text-sm text-slate-600">
          <Link to="/login" className="underline hover:text-slate-900">
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
        <p className="text-sm text-slate-600">
          Enter your college email and we will send you a reset link.
        </p>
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

        <SubmitButton pending={pending} pendingLabel="Sending…">
          Send reset link
        </SubmitButton>
      </form>

      <p className="text-sm text-slate-600">
        <Link to="/login" className="underline hover:text-slate-900">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
