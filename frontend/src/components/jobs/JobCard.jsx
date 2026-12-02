import {
  Briefcase,
  Building2,
  Calendar,
  Eye,
  MapPin,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  APPLICATION_STATUSES,
  EMPLOYMENT_TYPES,
  formatJobDate,
  getChoiceLabel,
  STATUS_BADGE_CLASSES,
  WORK_MODES,
} from '../../utils/jobUtils';
import Button from '../common/Button';

export default function JobCard({ job, onDelete }) {
  const statusStyle =
    STATUS_BADGE_CLASSES[job.status] || STATUS_BADGE_CLASSES.SAVED;
  const visibleSkills = Array.isArray(job.skills) ? job.skills.slice(0, 4) : [];
  const extraSkillsCount =
    Array.isArray(job.skills) && job.skills.length > 4
      ? job.skills.length - 4
      : 0;

  return (
    <article className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Briefcase className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <Link
                to={`/jobs/${job.id}`}
                className="block truncate text-base font-semibold text-slate-900 hover:text-indigo-700"
              >
                {job.title}
              </Link>
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
                <Building2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>{job.company_name}</span>
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle}`}
          >
            {getChoiceLabel(APPLICATION_STATUSES, job.status)}
          </span>
        </div>

        {job.description_preview && (
          <p className="text-sm leading-relaxed text-slate-600">
            {job.description_preview}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
          {job.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {job.location}
            </span>
          )}
          <span>{getChoiceLabel(WORK_MODES, job.work_mode)}</span>
          <span>{getChoiceLabel(EMPLOYMENT_TYPES, job.employment_type)}</span>
          {job.salary_range && <span>{job.salary_range}</span>}
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Added {formatJobDate(job.created_at)}
          </span>
        </div>

        {visibleSkills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {visibleSkills.map((skill) => (
              <span
                key={skill}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
              >
                {skill}
              </span>
            ))}
            {extraSkillsCount > 0 && (
              <span className="text-xs font-medium text-slate-500">
                +{extraSkillsCount} more
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
        <Link
          to={`/jobs/${job.id}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>View Details</span>
        </Link>

        <Button
          variant="secondary"
          onClick={() => onDelete(job)}
          className="border-red-200 px-3 py-2 text-xs text-red-700 hover:bg-red-50"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Delete</span>
        </Button>
      </div>
    </article>
  );
}
