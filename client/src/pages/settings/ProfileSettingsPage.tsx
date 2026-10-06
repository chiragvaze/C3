import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/useAuth';
import { useFormErrors } from '../../features/auth/useFormErrors';
import * as profileApi from '../../features/profile/profile.api';
import { FormField, TextareaField } from '../../components/ui/FormField';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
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
    <div className="mx-auto max-w-2xl space-y-8">
      <PageHeader
        title="Profile settings"
        description={
          <>
            Your public profile is at{' '}
            <Link
              to={`/u/${encodeURIComponent(user.profile.username)}`}
              className="font-medium text-accent hover:underline"
            >
              /u/{user.profile.username}
            </Link>
            . Your email address is never shown there.
          </>
        }
      />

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
    <Card padding="lg" className="space-y-5">
      <div className="space-y-1">
        <h2 className="font-display text-lg font-semibold tracking-tight text-ink">Your details</h2>
        <p className="text-sm text-muted">
          Name, department and bio appear on your public profile.
        </p>
      </div>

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

        <TextareaField
          id="bio"
          label="Bio"
          optional
          rows={4}
          maxLength={500}
          value={bio}
          hint={`${String(bio.length)}/500 characters`}
          error={errors.fields['bio']}
          onChange={(event) => {
            setBio(event.target.value);
          }}
        />

        <SubmitButton pending={pending} pendingLabel="Saving…">
          Save changes
        </SubmitButton>
      </form>
    </Card>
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
    <Card padding="lg" className="space-y-5">
      <div className="space-y-1">
        <h2 className="font-display text-lg font-semibold tracking-tight text-ink">Username</h2>
        <p className="text-sm text-muted">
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
    </Card>
  );
}
