import { useState } from 'react';
import {
  Briefcase,
  Building2,
  Link2,
  MapPin,
  Plus,
  X,
} from 'lucide-react';

import {
  APPLICATION_STATUSES,
  DESCRIPTION_MAX_LENGTH,
  DESCRIPTION_MIN_LENGTH,
  EMPLOYMENT_TYPES,
  validateJobForm,
  WORK_MODES,
} from '../../utils/jobUtils';
import Alert from '../common/Alert';
import Button from '../common/Button';
import InputField from '../common/InputField';

export default function JobForm({
  initialValues = null,
  onSubmit,
  onCancel,
  submitLabel = 'Save Job',
  isSubmitting = false,
  apiError = '',
  serverFieldErrors = {},
}) {
  const [formData, setFormData] = useState({
    title: initialValues?.title || '',
    company_name: initialValues?.company_name || '',
    location: initialValues?.location || '',
    employment_type: initialValues?.employment_type || 'FULL_TIME',
    work_mode: initialValues?.work_mode || 'ONSITE',
    status: initialValues?.status || 'SAVED',
    experience_level: initialValues?.experience_level || '',
    salary_range: initialValues?.salary_range || '',
    source_url: initialValues?.source_url || '',
    description: initialValues?.description || '',
    skills: Array.isArray(initialValues?.skills) ? initialValues.skills : [],
  });

  const [skillInput, setSkillInput] = useState('');
  const [localErrors, setLocalErrors] = useState({});

  const mergedErrors = {
    ...localErrors,
    ...serverFieldErrors,
  };

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (localErrors[name]) {
      setLocalErrors((prev) => ({ ...prev, [name]: '' }));
    }
  }

  function handleAddSkill() {
    const trimmed = skillInput.trim();
    if (!trimmed) {
      return;
    }
    const alreadyExists = formData.skills.some(
      (item) => item.toLowerCase() === trimmed.toLowerCase(),
    );
    if (!alreadyExists) {
      setFormData((prev) => ({
        ...prev,
        skills: [...prev.skills, trimmed],
      }));
    }
    setSkillInput('');
    if (localErrors.skills) {
      setLocalErrors((prev) => ({ ...prev, skills: '' }));
    }
  }

  function handleSkillKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddSkill();
    }
  }

  function handleRemoveSkill(target) {
    setFormData((prev) => ({
      ...prev,
      skills: prev.skills.filter((item) => item !== target),
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const errors = validateJobForm(formData);
    if (Object.keys(errors).length > 0) {
      setLocalErrors(errors);
      return;
    }

    setLocalErrors({});
    await onSubmit({
      title: formData.title.trim(),
      company_name: formData.company_name.trim(),
      location: formData.location.trim(),
      employment_type: formData.employment_type,
      work_mode: formData.work_mode,
      status: formData.status,
      experience_level: formData.experience_level.trim(),
      salary_range: formData.salary_range.trim(),
      source_url: formData.source_url.trim(),
      description: formData.description.trim(),
      skills: formData.skills,
    });
  }

  const descLength = formData.description.trim().length;

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {apiError && <Alert variant="error" message={apiError} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <InputField
          name="title"
          label="Job title"
          value={formData.title}
          onChange={handleChange}
          placeholder="e.g. Senior Python Backend Engineer"
          icon={Briefcase}
          error={mergedErrors.title}
          disabled={isSubmitting}
          required
        />

        <InputField
          name="company_name"
          label="Company name"
          value={formData.company_name}
          onChange={handleChange}
          placeholder="e.g. Acme Cloud"
          icon={Building2}
          error={mergedErrors.company_name}
          disabled={isSubmitting}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <label htmlFor="job-status" className="block text-sm font-medium text-slate-800">
            Application status
          </label>
          <select
            id="job-status"
            name="status"
            value={formData.status}
            onChange={handleChange}
            disabled={isSubmitting}
            className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          >
            {APPLICATION_STATUSES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="job-work-mode" className="block text-sm font-medium text-slate-800">
            Work mode
          </label>
          <select
            id="job-work-mode"
            name="work_mode"
            value={formData.work_mode}
            onChange={handleChange}
            disabled={isSubmitting}
            className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          >
            {WORK_MODES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="job-employment-type" className="block text-sm font-medium text-slate-800">
            Employment type
          </label>
          <select
            id="job-employment-type"
            name="employment_type"
            value={formData.employment_type}
            onChange={handleChange}
            disabled={isSubmitting}
            className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          >
            {EMPLOYMENT_TYPES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <InputField
          name="location"
          label="Location"
          value={formData.location}
          onChange={handleChange}
          placeholder="e.g. Remote - US"
          icon={MapPin}
          error={mergedErrors.location}
          disabled={isSubmitting}
        />

        <InputField
          name="experience_level"
          label="Experience level"
          value={formData.experience_level}
          onChange={handleChange}
          placeholder="e.g. 3+ years / Senior"
          error={mergedErrors.experience_level}
          disabled={isSubmitting}
        />

        <InputField
          name="salary_range"
          label="Salary range"
          value={formData.salary_range}
          onChange={handleChange}
          placeholder="e.g. $130k - $160k"
          error={mergedErrors.salary_range}
          disabled={isSubmitting}
        />
      </div>

      <InputField
        name="source_url"
        label="Job posting URL"
        type="url"
        value={formData.source_url}
        onChange={handleChange}
        placeholder="https://careers.example.com/job/123"
        icon={Link2}
        error={mergedErrors.source_url}
        disabled={isSubmitting}
      />

      <div className="space-y-1.5">
        <label htmlFor="job-skills-input" className="block text-sm font-medium text-slate-800">
          Skills &amp; qualifications
        </label>
        <div className="flex gap-2">
          <input
            id="job-skills-input"
            type="text"
            value={skillInput}
            onChange={(e) => setSkillInput(e.target.value)}
            onKeyDown={handleSkillKeyDown}
            placeholder="Add a skill (e.g. Python) and press Enter"
            disabled={isSubmitting}
            className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={handleAddSkill}
            disabled={isSubmitting || !skillInput.trim()}
            className="shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add</span>
          </Button>
        </div>
        {mergedErrors.skills && (
          <p className="text-xs font-medium text-red-600">{mergedErrors.skills}</p>
        )}
        {formData.skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {formData.skills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
              >
                <span>{skill}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveSkill(skill)}
                  disabled={isSubmitting}
                  aria-label={`Remove ${skill}`}
                  className="rounded p-0.5 hover:bg-indigo-100"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="job-description" className="block text-sm font-medium text-slate-800">
            Job description <span className="text-indigo-600">*</span>
          </label>
          <span className="text-xs text-slate-500">
            {descLength.toLocaleString()} / {DESCRIPTION_MAX_LENGTH.toLocaleString()} chars
            (min {DESCRIPTION_MIN_LENGTH})
          </span>
        </div>
        <textarea
          id="job-description"
          name="description"
          rows={6}
          value={formData.description}
          onChange={handleChange}
          placeholder="Paste the complete job description, responsibilities, and requirements..."
          disabled={isSubmitting}
          required
          aria-invalid={Boolean(mergedErrors.description)}
          className={`block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
            mergedErrors.description
              ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
              : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-100'
          }`}
        />
        {mergedErrors.description && (
          <p className="text-xs font-medium text-red-600">{mergedErrors.description}</p>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2.5 pt-2">
        {onCancel && (
          <Button
            type="button"
            variant="secondary"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" isLoading={isSubmitting}>
          {isSubmitting ? 'Saving...' : submitLabel}
        </Button>
      </div>
    </form>
  );
}
