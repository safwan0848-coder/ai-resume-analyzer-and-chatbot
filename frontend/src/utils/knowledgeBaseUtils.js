export const KB_CATEGORIES = [
  { value: 'PROGRAMMING_CONCEPTS', label: 'Programming Concepts' },
  { value: 'TECHNICAL_SKILLS', label: 'Technical Skills' },
  { value: 'CAREER_GUIDANCE', label: 'Career Guidance' },
  { value: 'INTERVIEW_PREP', label: 'Interview Preparation' },
  { value: 'JOB_ROLES', label: 'Job Roles' },
  { value: 'INDUSTRY_KNOWLEDGE', label: 'Industry Knowledge' },
  { value: 'GENERAL', label: 'General' },
];

export const KB_CATEGORY_LABELS = Object.fromEntries(
  KB_CATEGORIES.map((item) => [item.value, item.label])
);

export const KB_STATUS_BADGES = {
  PENDING: {
    label: 'Pending',
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  PROCESSING: {
    label: 'Processing',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  COMPLETED: {
    label: 'Completed',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  FAILED: {
    label: 'Failed',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const KB_MAX_FILE_SIZE = 10 * 1024 * 1024;
export const KB_ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt'];

export function formatKbFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '—';
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${bytes} B`;
}

export function formatKbDate(dateString) {
  if (!dateString) {
    return '—';
  }
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function validateKnowledgeUpload({ title, file, sourceUrl = '' }) {
  const errors = {};
  const trimmedTitle = (title || '').trim();

  if (!trimmedTitle) {
    errors.title = 'Document title is required.';
  } else if (trimmedTitle.length < 2) {
    errors.title = 'Title must be at least 2 characters long.';
  }

  if (!file) {
    errors.file = 'Please select a PDF, DOCX, or TXT file.';
  } else {
    const lowerName = (file.name || '').toLowerCase();
    const hasValidExt = KB_ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt) {
      errors.file = 'Unsupported file format. Allowed formats: PDF, DOCX, TXT.';
    } else if (file.size <= 0) {
      errors.file = 'The selected file is empty.';
    } else if (file.size > KB_MAX_FILE_SIZE) {
      errors.file = 'File size exceeds the 10 MB limit.';
    }
  }

  const trimmedUrl = (sourceUrl || '').trim();
  if (trimmedUrl) {
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.source_url = 'Source URL must start with http:// or https://.';
      }
    } catch {
      errors.source_url = 'Please enter a valid URL.';
    }
  }

  return errors;
}
