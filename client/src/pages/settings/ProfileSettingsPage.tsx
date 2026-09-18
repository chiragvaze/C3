import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/useAuth';
import { useFormErrors } from '../../features/auth/useFormErrors';
import * as profileApi from '../../features/profile/profile.api';
import { FormField } from '../../components/ui/FormField';
import { SubmitButton } from '../../components/ui/SubmitButton';
import { Alert } from '../../components/ui/Alert';

/**
 * Profile settings: edit details and change username (docs/UI-UX.md §13).
 *
 * The two are separate forms because they are separate documented endpoints
 * with different rules — a rename is rate-limited and rewrites history.
 */
export function ProfileSettingsPage() {
  const { user, refresh } = useAuth();

  if (!user) return null;

  return (
    <div className="max-w-xl space-y-12">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Profile settings</h1>
        <p className="text-sm text-slate-600">
          Your public profile is at{' '}
          <Link
            to={`/u/${encodeURIComponent(user.profile.username)}`}
            className="underline hover:text-slate-900"
          >
            /u/{user.profile.username}
          </Link>
          . Your email address is never shown there.
        </p>
      </header>

      <ProfileDetailsForm onSaved={refresh} />
      <UsernameForm onSaved={refresh} />
    </div>
  );
}

function ProfileDetailsForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const { user } = useAuth();
  const { errors, capture, clear } = useFormErrors();

  const [fullName, setFullName] = useState(user?.profile.fullName ?? '');
  const [department, setDepartment] = useState(user?.profile.department ?? '');
  const [year, setYear] = useState(user?.profile.year === null ? '' : String(user?.profile.year));
  const [bio, setBio] = useState(user?.profile.bio ?? '');
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!user) return null;
  const isStudent = user.role === 'STUDENT';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    setSaved(false);
    setPending(true);

    try {
      await profileApi.updateProfile({
        fullName,
        department,
        bio: bio.trim() === '' ? null : bio,
        // Only students carry a year; the server rejects it for teachers.
        ...(isStudent ? { year: year.trim() === '' ? null : Number(year) } : {}),
      });
      await onSaved();
      setSaved(true);
    } catch (error) {
      capture(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold tracking-tight">Your details</h2>

      {errors.message && <Alert tone="error">{errors.message}</Alert>}
      {saved && <Alert tone="success">Profile updated.</Alert>}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField
          id="fullName"
          label="Full name"
          required
          value={fullName}
          error={errors.fields['fullName']}
          onChange={(event) => {
            setFullName(event.target.value);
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

        {isStudent && (
          <FormField
            id="year"
            label="Year"
            type="number"
            step="any"
            value={year}
            hint="Leave blank to remove."
            error={errors.fields['year']}
            onChange={(event) => {
              setYear(event.target.value);
            }}
          />
        )}

        <div className="space-y-1.5">
          <label htmlFor="bio" className="block text-sm font-medium text-slate-800">
            Bio
          </label>
          <textarea
            id="bio"
            rows={4}
            maxLength={500}
            value={bio}
            aria-invalid={errors.fields['bio'] ? true : undefined}
            aria-describedby={errors.fields['bio'] ? 'bio-error' : undefined}
            onChange={(event) => {
              setBio(event.target.value);
            }}
            className={`w-full rounded-md border px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
              errors.fields['bio'] ? 'border-rose-400' : 'border-slate-300'
            }`}
          />
          <p className="text-xs text-slate-500">{bio.length}/500</p>
          {errors.fields['bio'] && (
            <p id="bio-error" className="text-xs text-rose-700">
              {errors.fields['bio']}
            </p>
          )}
        </div>

        <SubmitButton pending={pending} pendingLabel="Saving…">
          Save changes
        </SubmitButton>
      </form>
    </section>
  );
}

function UsernameForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const { user } = useAuth();
  const { errors, capture, clear } = useFormErrors();

  const [username, setUsername] = useState(user?.profile.username ?? '');
  const [pending, setPending] = useState(false);
  const [changedTo, setChangedTo] = useState<string | null>(null);

  if (!user) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clear();
    setChangedTo(null);
    setPending(true);

    try {
      const result = await profileApi.updateUsername(username);
      await onSaved();
      setChangedTo(result.user.profile.username);
    } catch (error) {
      capture(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4 border-t border-slate-200 pt-8">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight">Username</h2>
        <p className="text-sm text-slate-600">
          Changing this updates your profile URL. Links using your previous username keep working.
        </p>
      </div>

      {errors.message && <Alert tone="error">{errors.message}</Alert>}
      {changedTo && (
        <Alert tone="success">Username updated. Your profile is now at /u/{changedTo}.</Alert>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField
          id="username"
          label="Username"
          required
          value={username}
          hint="Lowercase letters, numbers, dots, hyphens and underscores."
          error={errors.fields['username']}
          onChange={(event) => {
            setUsername(event.target.value);
          }}
        />

        <SubmitButton pending={pending} pendingLabel="Updating…">
          Change username
        </SubmitButton>
      </form>
    </section>
  );
}
