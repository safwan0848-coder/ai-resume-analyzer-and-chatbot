const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email) {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  return '';
}

export function validateName(value, label) {
  const trimmed = (value || '').trim();
  if (!trimmed) {
    return `${label} is required.`;
  }
  if (trimmed.length > 150) {
    return `${label} must be 150 characters or fewer.`;
  }
  return '';
}

export function validateLoginForm({ email, password }) {
  const errors = {};

  const emailError = validateEmail(email);
  if (emailError) {
    errors.email = emailError;
  }

  if (!password) {
    errors.password = 'Password is required.';
  }

  return errors;
}

export function validateRegistrationForm({
  email,
  first_name,
  last_name,
  password,
  password_confirm,
}) {
  const errors = {};

  const emailError = validateEmail(email);
  if (emailError) {
    errors.email = emailError;
  }

  const firstNameError = validateName(first_name, 'First name');
  if (firstNameError) {
    errors.first_name = firstNameError;
  }

  const lastNameError = validateName(last_name, 'Last name');
  if (lastNameError) {
    errors.last_name = lastNameError;
  }

  if (!password) {
    errors.password = 'Password is required.';
  } else if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters long.';
  } else if (/^\d+$/.test(password)) {
    errors.password = 'Password cannot be entirely numeric.';
  }

  if (!password_confirm) {
    errors.password_confirm = 'Please confirm your password.';
  } else if (password !== password_confirm) {
    errors.password_confirm = 'Passwords do not match.';
  }

  return errors;
}

export function validateProfileForm({ first_name, last_name }) {
  const errors = {};

  const firstNameError = validateName(first_name, 'First name');
  if (firstNameError) {
    errors.first_name = firstNameError;
  }

  const lastNameError = validateName(last_name, 'Last name');
  if (lastNameError) {
    errors.last_name = lastNameError;
  }

  return errors;
}
