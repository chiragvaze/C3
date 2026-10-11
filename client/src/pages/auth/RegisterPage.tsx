import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import * as authApi from '../../features/auth/auth.api';
import type { RegistrationPayload } from '../../features/auth/auth.types';
import { useFormErrors } from '../../features/auth/useFormErrors';
import { suggestUsername } from '../../features/profile/suggestUsername';
import { FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';
import { AuthShell } from './AuthShell';

type Role = 'STUDENT' | 'TEACHER';

/**
 * Student and Teacher registration (docs/USER-FLOWS.md §2, §3).
 *
 * The two flows differ only by the `year` field and by what happens after
 * verification — teachers additionally wait for Admin approval. Both are
 * enforced server-side; this form only reflects them.
 */
export function RegisterPage() {
  const { errors, capture, clear } = useFormErrors();

  const [role, setRole] = useState<Role>('STUDENT');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [department, setDepartment] = useState('');
  const [year, setYear] = useState('1');
  const [password, setPassword] = useState('');
  // Tracks whether the user has taken control of the username field, so the
  // suggestion stops overwriting their choice (docs/PRD.md §7.3).
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<{ message: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    setPending(true);

    const base = { email, password, fullName, username, collegeId, department };
    const payload: RegistrationPayload =
      role === 'STUDENT'
        ? { ...base, role: 'STUDENT', year: Number(year) }
        : { ...base, role: 'TEACHER' };

    try {
      const result = await authApi.register(payload);
      setDone({ message: result.message });
    } catch (error) {
      capture(error);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <AuthShell
        title="Check your email"
        description="One more step before you can sign in."
        footer={
          <p>
            Already verified?{' '}
            <Link to="/login" className="font-medium text-accent hover:underline">
              Sign in
            </Link>
          </p>
        }
      >
        <Alert tone="success">{done.message}</Alert>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your Core Coding Club account"
      description="An official college email address is required."
      width="wide"
      footer={
        <p>
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.message && <Alert tone="error">{errors.message}</Alert>}

        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-ink">I am a</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['STUDENT', 'TEACHER'] as const).map((option) => (
              <label
                key={option}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${
                  role === option
                    ? 'border-accent/40 bg-accent-soft text-ink'
                    : 'border-line text-muted hover:border-line-strong hover:text-ink'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value={option}
                  checked={role === option}
                  className="h-4 w-4 accent-[var(--c3-accent)]"
                  onChange={() => {
                    setRole(option);
                  }}
                />
                {option === 'STUDENT' ? 'Student' : 'Teacher'}
              </label>
            ))}
          </div>
        </fieldset>

        {role === 'TEACHER' && (
          <Alert tone="info">
            Teacher accounts are reviewed by an administrator after email verification.
          </Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="fullName"
            label="Full name"
            autoComplete="name"
            required
            value={fullName}
            error={errors.fields['fullName']}
            onChange={(event) => {
              const nextName = event.target.value;
              setFullName(nextName);
              // Offer a username derived from the name until the user edits it.
              if (!usernameEdited) setUsername(suggestUsername(nextName));
            }}
          />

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
            id="username"
            label="Username"
            autoComplete="username"
            required
            value={username}
            hint="Suggested from your name. Lowercase letters, numbers, dots, hyphens and underscores."
            error={errors.fields['username']}
            onChange={(event) => {
              setUsernameEdited(true);
              setUsername(event.target.value);
            }}
          />

          <FormField
            id="collegeId"
            label={role === 'STUDENT' ? 'Student ID' : 'Employee ID'}
            required
            value={collegeId}
            error={errors.fields['collegeId']}
            onChange={(event) => {
              setCollegeId(event.target.value);
            }}
          />

          <FormField
            id="department"
            label="Department"
            required
            value={department}
            error={errors.fields['department']}
            onChange={(event) => {
              setDepartment(event.target.value);
            }}
          />
        </div>

        {role === 'STUDENT' && (
          <FormField
            id="year"
            label="Year"
            type="number"
            // "any" because no integer constraint is documented for year.
            step="any"
            required
            value={year}
            error={errors.fields['year']}
            onChange={(event) => {
              setYear(event.target.value);
            }}
          />
        )}

        <FormField
          id="password"
          label="Password"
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

        <p className="text-xs leading-relaxed text-muted">
          By creating an account you agree to the{' '}
          <Link to="/terms-of-service" className="font-medium text-accent hover:underline">
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link to="/community-guidelines" className="font-medium text-accent hover:underline">
            Community Guidelines
          </Link>
          , and acknowledge the{' '}
          <Link to="/privacy-policy" className="font-medium text-accent hover:underline">
            Privacy Policy
          </Link>
          .
        </p>

        <SubmitButton pending={pending} pendingLabel="Creating account…">
          Create account
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
