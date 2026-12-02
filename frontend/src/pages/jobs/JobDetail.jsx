import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  MapPin,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import JobDeleteDialog from '../../components/jobs/JobDeleteDialog';
import JobForm from '../../components/jobs/JobForm';
import { jobService } from '../../services/jobService';
import { parseApiError } from '../../utils/errorHandler';
import {
  APPLICATION_STATUSES,
  EMPLOYMENT_TYPES,
  formatJobDate,
  getChoiceLabel,
  STATUS_BADGE_CLASSES,
  WORK_MODES,
} from '../../utils/jobUtils';

export default function JobDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [job, setJob] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveFieldErrors, setSaveFieldErrors] = useState({});
  const [successMessage, setSuccessMessage] = useState('');

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchDetail = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await jobService.getJob(id);
      setJob(data);
    } catch (error) {
      const parsed = parseApiError(error, 'Job not found.');
      setLoadError(parsed.message);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialJob() {
      try {
        const data = await jobService.getJob(id);
        if (!cancelled) {
          setJob(data);
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Job not found.');
          setLoadError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitialJob();

    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleUpdateJob(payload) {
    setIsSaving(true);
    setSaveError('');
    setSaveFieldErrors({});
    setSuccessMessage('');

    try {
      const updated = await jobService.updateJob(id, payload);
      setJob(updated);
      setIsEditing(false);
      setSuccessMessage('Job details updated successfully.');
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to update job.');
      setSaveError(parsed.message);
      setSaveFieldErrors(parsed.fieldErrors);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteConfirm(targetJob) {
    setIsDeleting(true);
    setDeleteError('');
    try {
      await jobService.deleteJob(targetJob.id);
      navigate('/jobs', {
        replace: true,
        state: { successMessage: `Deleted "${targetJob.title}".` },
      });
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to delete job.');
      setDeleteError(parsed.message);
      setIsDeleting(false);
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-14 shadow-xs">
        <Spinner label="Loading job details..." />
      </div>
    );
  }

  if (loadError || !job) {
    return (
      <div className="space-y-4">
        <Link
          to="/jobs"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Jobs</span>
        </Link>
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <Alert variant="error" message={loadError || 'Job not found.'} />
          <Button variant="secondary" onClick={fetchDetail}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      </div>
    );
  }

  const statusStyle =
    STATUS_BADGE_CLASSES[job.status] || STATUS_BADGE_CLASSES.SAVED;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-1.5">
          <Link
            to="/jobs"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Jobs</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {job.title}
            </h1>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyle}`}
            >
              {getChoiceLabel(APPLICATION_STATUSES, job.status)}
            </span>
          </div>

          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
            <Building2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span>{job.company_name}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            onClick={() => {
              setSaveError('');
              setSaveFieldErrors({});
              setIsEditing((prev) => !prev);
            }}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span>{isEditing ? 'Cancel Edit' : 'Edit Job'}</span>
          </Button>

          <Button
            variant="secondary"
            onClick={() => {
              setDeleteError('');
              setShowDeleteDialog(true);
            }}
            className="border-red-200 text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete</span>
          </Button>
        </div>
      </div>

      {successMessage && <Alert variant="success" message={successMessage} />}

      {isEditing ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Edit Job Details
            </h2>
          </div>
          <JobForm
            key={job.id}
            initialValues={job}
            onSubmit={handleUpdateJob}
            onCancel={() => setIsEditing(false)}
            submitLabel="Save Changes"
            isSubmitting={isSaving}
            apiError={saveError}
            serverFieldErrors={saveFieldErrors}
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-1">
            <h2 className="border-b border-slate-100 pb-3 text-base font-semibold text-slate-900">
              Job Overview
            </h2>

            <dl className="space-y-3.5 text-sm">
              <div>
                <dt className="text-xs font-medium text-slate-500">Employment Type</dt>
                <dd className="font-medium text-slate-900">
                  {getChoiceLabel(EMPLOYMENT_TYPES, job.employment_type)}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-slate-500">Work Mode</dt>
                <dd className="font-medium text-slate-900">
                  {getChoiceLabel(WORK_MODES, job.work_mode)}
                </dd>
              </div>

              {job.location && (
                <div className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  <div>
                    <dt className="text-xs font-medium text-slate-500">Location</dt>
                    <dd className="font-medium text-slate-900">{job.location}</dd>
                  </div>
                </div>
              )}

              {job.experience_level && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Experience</dt>
                  <dd className="font-medium text-slate-900">{job.experience_level}</dd>
                </div>
              )}

              {job.salary_range && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Salary Range</dt>
                  <dd className="font-medium text-slate-900">{job.salary_range}</dd>
                </div>
              )}

              {job.source_url && (
                <div>
                  <dt className="text-xs font-medium text-slate-500">Source Posting</dt>
                  <dd>
                    <a
                      href={job.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      <span>Open posting</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </dd>
                </div>
              )}

              <div className="flex items-start gap-2 pt-2 border-t border-slate-100">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-medium text-slate-500">Created</dt>
                  <dd className="font-medium text-slate-900">
                    {formatJobDate(job.created_at, true)}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <dt className="text-xs font-medium text-slate-500">Last Updated</dt>
                  <dd className="font-medium text-slate-900">
                    {formatJobDate(job.updated_at, true)}
                  </dd>
                </div>
              </div>
            </dl>
          </section>

          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
            {Array.isArray(job.skills) && job.skills.length > 0 && (
              <div className="space-y-2 border-b border-slate-100 pb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Skills &amp; Qualifications
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {job.skills.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h2 className="text-base font-semibold text-slate-900">
                Full Job Description
              </h2>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {job.description}
              </div>
            </div>
          </section>
        </div>
      )}

      <JobDeleteDialog
        job={showDeleteDialog ? job : null}
        onConfirm={handleDeleteConfirm}
        onCancel={() => {
          if (!isDeleting) {
            setShowDeleteDialog(false);
            setDeleteError('');
          }
        }}
        isDeleting={isDeleting}
        error={deleteError}
      />
    </div>
  );
}
