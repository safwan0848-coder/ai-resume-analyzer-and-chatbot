const STATUS_MESSAGES = {
  400: 'Please review the highlighted fields and try again.',
  401: 'Your session is invalid or has expired. Please sign in again.',
  403: 'You do not have permission to perform this action.',
  404: 'The requested service endpoint could not be found.',
  429: 'Too many requests. Please wait a moment and try again.',
};

function extractFirstMessage(value) {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value) && value.length > 0) {
    return extractFirstMessage(value[0]);
  }
  if (value && typeof value === 'object') {
    const firstKey = Object.keys(value)[0];
    if (firstKey) {
      return extractFirstMessage(value[firstKey]);
    }
  }
  return null;
}

export function parseApiError(error, fallbackMessage = 'Something went wrong. Please try again.') {
  if (!error || !error.response) {
    return {
      status: null,
      message: 'Unable to reach the server. Please check your network connection and ensure the API server is running.',
      fieldErrors: {},
    };
  }

  const { status, data } = error.response;

  if (status >= 500) {
    return {
      status,
      message: 'A server error occurred. Please try again later.',
      fieldErrors: {},
    };
  }

  const fieldErrors = {};
  let message = STATUS_MESSAGES[status] || fallbackMessage;

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (typeof data.detail === 'string' && data.detail.trim()) {
      message = data.detail;
    }

    if (Array.isArray(data.non_field_errors) && data.non_field_errors.length > 0) {
      message = String(data.non_field_errors[0]);
    } else if (typeof data.non_field_errors === 'string') {
      message = data.non_field_errors;
    }

    for (const [key, value] of Object.entries(data)) {
      if (key === 'detail' || key === 'non_field_errors' || key === 'code') {
        continue;
      }
      const extracted = extractFirstMessage(value);
      if (extracted) {
        fieldErrors[key] = extracted;
      }
    }

    if (
      status === 400 &&
      !data.detail &&
      !data.non_field_errors &&
      Object.keys(fieldErrors).length > 0
    ) {
      message = 'Please fix the validation errors below.';
    }
  }

  return {
    status,
    message,
    fieldErrors,
  };
}

export async function normalizeBlobError(error) {
  const data = error?.response?.data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      const text = await data.text();
      error.response.data = JSON.parse(text);
    } catch {
      error.response.data = {};
    }
  }
  return error;
}
