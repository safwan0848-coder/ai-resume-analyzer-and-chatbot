import { useEffect, useState } from 'react';
import { Calendar, Check, Hash, Mail, ShieldCheck, User } from 'lucide-react';

import Alert from '../components/common/Alert';
import Button from '../components/common/Button';
import InputField from '../components/common/InputField';
import Spinner from '../components/common/Spinner';
import { useAuth } from '../hooks/useAuth';
import { parseApiError } from '../utils/errorHandler';
import { validateProfileForm } from '../utils/validation';

function formatDateTime(dateString) {
  if (!dateString) {
    return '—';
  }
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function Profile() {
  const { user, fetchProfile, updateProfile } = useAuth();

  const [formData, setFormData] = useState({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadProfile() {
      setIsRefreshingProfile(true);
      try {
        const profile = await fetchProfile();
        if (isMounted && profile) {
          setFormData({
            first_name: profile.first_name || '',
            last_name: profile.last_name || '',
          });
        }
      } catch (error) {
        if (isMounted) {
          const parsed = parseApiError(error, 'Failed to load profile details.');
          setApiError(parsed.message);
        }
      } finally {
        if (isMounted) {
          setIsRefreshingProfile(false);
        }
      }
    }

    loadProfile();

    return () => {
      isMounted = false;
    };
  }, [fetchProfile]);

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (apiError) {
      setApiError('');
    }
    if (successMessage) {
      setSuccessMessage('');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setApiError('');
    setSuccessMessage('');

    const validationErrors = validateProfileForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateProfile({
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
      });
      setFormData({
        first_name: updated.first_name || '',
        last_name: updated.last_name || '',
      });
      setSuccessMessage('Your profile has been updated.');
    } catch (error) {
      const parsed = parseApiError(error, 'Unable to update your profile.');
      setFieldErrors(parsed.fieldErrors);
      setApiError(parsed.message);
    } finally {
      setIsSaving(false);
    }
  }

  if (isRefreshingProfile && !user) {
    return <Spinner label="Loading your profile..." />;
  }

  const fullName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim() || '—';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile &amp; Account
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          View your account information and update your personal details.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-1">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-700">
              <User className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-slate-900">
                {fullName}
              </h2>
              <p className="truncate text-xs text-slate-500">{user?.email || '—'}</p>
            </div>
          </div>

          <dl className="mt-4 space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <Hash className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Account ID</dt>
                <dd className="font-medium text-slate-900">{user?.id ?? '—'}</dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-xs font-medium text-slate-500">Email</dt>
                <dd className="break-all font-medium text-slate-900">
                  {user?.email || '—'}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Date Joined</dt>
                <dd className="font-medium text-slate-900">
                  {formatDateTime(user?.date_joined)}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">Authentication</dt>
                <dd className="font-medium text-emerald-700">Email &amp; JWT Active</dd>
              </div>
            </div>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Personal Information
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Update your first and last name. Email changes are currently disabled.
            </p>
          </div>

          <div className="mt-5 space-y-4">
            {successMessage && <Alert variant="success" message={successMessage} />}
            {apiError && <Alert variant="error" message={apiError} />}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <InputField
                  name="first_name"
                  label="First name"
                  value={formData.first_name}
                  onChange={handleChange}
                  placeholder="First name"
                  autoComplete="given-name"
                  icon={User}
                  error={fieldErrors.first_name}
                  disabled={isSaving}
                  required
                />

                <InputField
                  name="last_name"
                  label="Last name"
                  value={formData.last_name}
                  onChange={handleChange}
                  placeholder="Last name"
                  autoComplete="family-name"
                  icon={User}
                  error={fieldErrors.last_name}
                  disabled={isSaving}
                  required
                />
              </div>

              <InputField
                name="email"
                label="Email address"
                type="email"
                value={user?.email || ''}
                onChange={() => {}}
                icon={Mail}
                helperText="Email address is read-only and serves as your login identifier."
                readOnly
              />

              <div className="flex justify-end pt-2">
                <Button type="submit" isLoading={isSaving}>
                  {!isSaving && <Check className="h-4 w-4" aria-hidden="true" />}
                  <span>{isSaving ? 'Saving changes...' : 'Save changes'}</span>
                </Button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
