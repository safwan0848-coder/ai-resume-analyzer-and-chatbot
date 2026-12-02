export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_RESUME_EXTENSIONS = ['.pdf', '.docx'];

export function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatResumeDate(dateString, includeTime = false) {
  if (!dateString) {
    return '—';
  }
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  if (includeTime) {
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function validateResumeTitle(title) {
  const trimmed = (title || '').trim();
  if (!trimmed) {
    return 'Resume title is required.';
  }
  if (trimmed.length > 255) {
    return 'Resume title must be 255 characters or fewer.';
  }
  return '';
}

export function validateResumeFileSelection(file) {
  if (!file) {
    return 'Please select a PDF or DOCX resume file.';
  }

  const name = (file.name || '').toLowerCase();
  const hasValidExt = ALLOWED_RESUME_EXTENSIONS.some((ext) => name.endsWith(ext));
  if (!hasValidExt) {
    return 'Unsupported file format. Only PDF (.pdf) and DOCX (.docx) files are allowed.';
  }

  if (typeof file.size === 'number' && file.size <= 0) {
    return 'The selected file is empty.';
  }

  if (typeof file.size === 'number' && file.size > MAX_RESUME_SIZE_BYTES) {
    return 'File size exceeds the 5 MB maximum limit.';
  }

  return '';
}

export function validateResumeUpload({ title, file }) {
  const errors = {};
  const titleError = validateResumeTitle(title);
  if (titleError) {
    errors.title = titleError;
  }
  const fileError = validateResumeFileSelection(file);
  if (fileError) {
    errors.file = fileError;
  }
  return errors;
}
