import { useState } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import PasswordField from '../../components/auth/PasswordField';
import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import InputField from '../../components/common/InputField';
import { useAuth } from '../../hooks/useAuth';
import { parseApiError } from '../../utils/errorHandler';
import { validateLoginForm } from '../../utils/validation';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [formData, setFormData] = useState({
    email: location.state?.email || '',
    password: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [infoMessage, setInfoMessage] = useState(
    location.state?.successMessage || '',
  );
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
    setInfoMessage('');

    const validationErrors = validateLoginForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        email: formData.email.trim(),
        password: formData.password,
      });
      const rawDestination = location.state?.from?.pathname;
      const destination =
        typeof rawDestination === 'string' &&
        rawDestination.startsWith('/') &&
        !rawDestination.startsWith('//')
          ? rawDestination
          : '/dashboard';
      navigate(destination, { replace: true });
    } catch (error) {
      const parsed = parseApiError(error, 'Invalid email or password.');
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
          Sign in to your account
        </h1>
        <p className="text-sm text-slate-600">
          Enter your email and password to access CareerMind AI.
        </p>
      </div>

      {infoMessage && <Alert variant="success" message={infoMessage} />}
      {apiError && <Alert variant="error" message={apiError} />}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
          placeholder="Enter your password"
          autoComplete="current-password"
          error={fieldErrors.password}
          disabled={isSubmitting}
          required
        />

        <Button
          type="submit"
          fullWidth
          isLoading={isSubmitting}
          className="mt-2"
        >
          <span>{isSubmitting ? 'Signing in...' : 'Sign in'}</span>
          {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
        </Button>
      </form>

      <p className="border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
        Don&apos;t have an account?{' '}
        <Link
          to="/register"
          className="font-semibold text-indigo-600 hover:text-indigo-700"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
