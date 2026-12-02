export const ANALYSIS_STATUS_BADGES = {
  COMPLETED: 'bg-emerald-50 text-emerald-700',
  FAILED: 'bg-red-50 text-red-700',
  PROCESSING: 'bg-indigo-50 text-indigo-700',
  PENDING: 'bg-slate-100 text-slate-700',
};

export const ALIGNMENT_STATUS_BADGES = {
  MET: 'bg-emerald-50 text-emerald-700',
  PARTIAL: 'bg-amber-50 text-amber-700',
  NOT_MET: 'bg-red-50 text-red-700',
  UNKNOWN: 'bg-slate-100 text-slate-600',
};

export const COMPONENT_LABELS = {
  required_skills: 'Required Skills (50%)',
  preferred_skills: 'Preferred Skills (15%)',
  experience: 'Experience Alignment (20%)',
  education: 'Education Alignment (10%)',
  projects: 'Project Evidence (5%)',
};

export function formatAnalysisDate(dateString, includeTime = false) {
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
