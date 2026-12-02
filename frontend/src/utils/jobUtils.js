export const DESCRIPTION_MIN_LENGTH = 30;
export const DESCRIPTION_MAX_LENGTH = 30000;
export const MAX_SKILLS_COUNT = 50;
export const MAX_SKILL_LENGTH = 60;

export const EMPLOYMENT_TYPES = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERNSHIP', label: 'Internship' },
  { value: 'FREELANCE', label: 'Freelance' },
];

export const WORK_MODES = [
  { value: 'ONSITE', label: 'On-site' },
  { value: 'REMOTE', label: 'Remote' },
  { value: 'HYBRID', label: 'Hybrid' },
];

export const APPLICATION_STATUSES = [
  { value: 'SAVED', label: 'Saved' },
  { value: 'APPLIED', label: 'Applied' },
  { value: 'INTERVIEWING', label: 'Interviewing' },
  { value: 'OFFER', label: 'Offer' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ARCHIVED', label: 'Archived' },
];

export const STATUS_BADGE_CLASSES = {
  SAVED: 'bg-slate-100 text-slate-700',
  APPLIED: 'bg-blue-50 text-blue-700',
  INTERVIEWING: 'bg-indigo-50 text-indigo-700',
  OFFER: 'bg-emerald-50 text-emerald-700',
  REJECTED: 'bg-red-50 text-red-700',
  ARCHIVED: 'bg-amber-50 text-amber-700',
};

export function getChoiceLabel(choices, value) {
  const match = choices.find((item) => item.value === value);
  return match ? match.label : value || '—';
}

export function formatJobDate(dateString, includeTime = false) {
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

export function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateJobForm({
  title,
  company_name,
  description,
  source_url,
  skills = [],
}) {
  const errors = {};

  if (!(title || '').trim()) {
    errors.title = 'Job title is required.';
  } else if (title.trim().length > 255) {
    errors.title = 'Job title must be 255 characters or fewer.';
  }

  if (!(company_name || '').trim()) {
    errors.company_name = 'Company name is required.';
  } else if (company_name.trim().length > 255) {
    errors.company_name = 'Company name must be 255 characters or fewer.';
  }

  const trimmedDesc = (description || '').trim();
  if (!trimmedDesc) {
    errors.description = 'Job description is required.';
  } else if (trimmedDesc.length < DESCRIPTION_MIN_LENGTH) {
    errors.description = `Job description must be at least ${DESCRIPTION_MIN_LENGTH} characters long.`;
  } else if (trimmedDesc.length > DESCRIPTION_MAX_LENGTH) {
    errors.description = `Job description cannot exceed ${DESCRIPTION_MAX_LENGTH} characters.`;
  }

  const trimmedUrl = (source_url || '').trim();
  if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
    errors.source_url = 'Enter a valid HTTP or HTTPS URL.';
  }

  if (Array.isArray(skills)) {
    if (skills.length > MAX_SKILLS_COUNT) {
      errors.skills = `You can specify at most ${MAX_SKILLS_COUNT} skills.`;
    } else if (skills.some((s) => s.length > MAX_SKILL_LENGTH)) {
      errors.skills = `Each skill must be ${MAX_SKILL_LENGTH} characters or fewer.`;
    }
  }

  return errors;
}
