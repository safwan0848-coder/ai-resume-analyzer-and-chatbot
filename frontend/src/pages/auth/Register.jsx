import { useState } from 'react';
import { ArrowRight, Mail, User } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import PasswordField from '../../components/auth/PasswordField';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import InputField from '../../components/common/InputField';
import { useAuth } from '../../hooks/useAuth';
import { parseApiError } from '../../utils/errorHandler';
import { validateRegistrationForm } from '../../utils/validation';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    password_confirm: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (apiError) {
      setApiError('');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setApiError('');

    const validationErrors = validateRegistrationForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await register({
        first_name: formData.first_name.trim(),
        last_name: formData.last_name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        password_confirm: formData.password_confirm,
      });

      navigate('/login', {
        replace: true,
        state: {
          email: response?.user?.email || formData.email.trim(),
          successMessage:
            response?.message ||
            'Account created successfully. Please sign in to continue.',
        },
      });
    } catch (error) {
      const parsed = parseApiError(
        error,
        'Unable to create your account. Please review your details.',
      );
      setFieldErrors(parsed.fieldErrors);
      setApiError(parsed.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Create your account
        </h1>
        <p className="text-sm text-slate-600">
          Get started with CareerMind AI using your email address.
        </p>
      </div>

      {apiError && <Alert variant="error" message={apiError} />}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InputField
            name="first_name"
            label="First name"
            value={formData.first_name}
            onChange={handleChange}
            placeholder="John"
            autoComplete="given-name"
            icon={User}
            error={fieldErrors.first_name}
            disabled={isSubmitting}
            required
          />

          <InputField
            name="last_name"
            label="Last name"
            value={formData.last_name}
            onChange={handleChange}
            placeholder="Doe"
            autoComplete="family-name"
            icon={User}
            error={fieldErrors.last_name}
            disabled={isSubmitting}
            required
          />
        </div>

        <InputField
          name="email"
          label="Email address"
          type="email"
          value={formData.email}
          onChange={handleChange}
          placeholder="you@example.com"
          autoComplete="email"
          icon={Mail}
          error={fieldErrors.email}
          disabled={isSubmitting}
          required
        />

        <PasswordField
          name="password"
          label="Password"
          value={formData.password}
          onChange={handleChange}
          placeholder="Create a strong password"
          autoComplete="new-password"
          helperText="Use at least 8 characters with a mix of letters, numbers, and symbols."
          error={fieldErrors.password}
          disabled={isSubmitting}
          required
        />

        <PasswordField
          name="password_confirm"
          label="Confirm password"
          value={formData.password_confirm}
          onChange={handleChange}
          placeholder="Re-enter your password"
          autoComplete="new-password"
          error={fieldErrors.password_confirm}
          disabled={isSubmitting}
          required
        />

        <Button
          type="submit"
          fullWidth
          isLoading={isSubmitting}
          className="mt-2"
        >
          <span>{isSubmitting ? 'Creating account...' : 'Create account'}</span>
          {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
        </Button>
      </form>

      <p className="border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link
          to="/login"
          className="font-semibold text-indigo-600 hover:text-indigo-700"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
