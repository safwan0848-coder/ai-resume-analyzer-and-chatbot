import { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useLocation } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import JobCard from '../../components/jobs/JobCard';
import JobDeleteDialog from '../../components/jobs/JobDeleteDialog';
import JobForm from '../../components/jobs/JobForm';
import { jobService } from '../../services/jobService';
import { parseApiError } from '../../utils/errorHandler';
import {
  APPLICATION_STATUSES,
  EMPLOYMENT_TYPES,
  WORK_MODES,
} from '../../utils/jobUtils';

export default function JobList() {
  const location = useLocation();

  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState({
    count: 0,
    next: null,
    previous: null,
    page: 1,
  });

  const [filters, setFilters] = useState({
    search: '',
    status: '',
    work_mode: '',
    employment_type: '',
  });
  const [searchInput, setSearchInput] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [bannerMessage, setBannerMessage] = useState(
    location.state?.successMessage || '',
  );

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createFieldErrors, setCreateFieldErrors] = useState({});

  const [jobToDelete, setJobToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchJobs = useCallback(async (page = 1, activeFilters = filters) => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await jobService.listJobs({ page, ...activeFilters });
      setJobs(Array.isArray(data.results) ? data.results : []);
      setPagination({
        count: data.count ?? 0,
        next: data.next ?? null,
        previous: data.previous ?? null,
        page,
      });
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to load your jobs.');
      setLoadError(parsed.message);
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialJobs() {
      try {
        const data = await jobService.listJobs({ page: 1 });
        if (!cancelled) {
          setJobs(Array.isArray(data.results) ? data.results : []);
          setPagination({
            count: data.count ?? 0,
            next: data.next ?? null,
            previous: data.previous ?? null,
            page: 1,
          });
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Failed to load your jobs.');
          setLoadError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitialJobs();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleFilterChange(name, value) {
    const nextFilters = { ...filters, [name]: value };
    setFilters(nextFilters);
    await fetchJobs(1, nextFilters);
  }

  async function handleSearchSubmit(event) {
    event.preventDefault();
    const nextFilters = { ...filters, search: searchInput.trim() };
    setFilters(nextFilters);
    await fetchJobs(1, nextFilters);
  }

  async function handleClearFilters() {
    const cleared = {
      search: '',
      status: '',
      work_mode: '',
      employment_type: '',
    };
    setSearchInput('');
    setFilters(cleared);
    await fetchJobs(1, cleared);
  }

  async function handleCreateJob(payload) {
    setIsCreating(true);
    setCreateError('');
    setCreateFieldErrors({});
    setBannerMessage('');

    try {
      const created = await jobService.createJob(payload);
      setShowCreateForm(false);
      setBannerMessage(`Added "${created.title}" at ${created.company_name}.`);
      await fetchJobs(1, filters);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to create job.');
      setCreateError(parsed.message);
      setCreateFieldErrors(parsed.fieldErrors);
    } finally {
      setIsCreating(false);
    }
  }

  async function handleDeleteConfirm(job) {
    setIsDeleting(true);
    setDeleteError('');
    setBannerMessage('');

    try {
      await jobService.deleteJob(job.id);
      setJobToDelete(null);
      setBannerMessage(`Deleted "${job.title}".`);
      const targetPage =
        jobs.length === 1 && pagination.page > 1
          ? pagination.page - 1
          : pagination.page;
      await fetchJobs(targetPage, filters);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to delete job.');
      setDeleteError(parsed.message);
    } finally {
      setIsDeleting(false);
    }
  }

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.work_mode || filters.employment_type,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Job Opportunities
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Save and organize job descriptions to track applications and prepare for AI analysis.
          </p>
        </div>

        <Button
          onClick={() => {
            setCreateError('');
            setCreateFieldErrors({});
            setShowCreateForm((prev) => !prev);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{showCreateForm ? 'Close Form' : 'Add Job'}</span>
        </Button>
      </div>

      {bannerMessage && <Alert variant="success" message={bannerMessage} />}

      {showCreateForm && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Add a new job opportunity
            </h2>
            <p className="text-xs text-slate-500">
              Provide the job title, company, and full job description.
            </p>
          </div>
          <JobForm
            onSubmit={handleCreateJob}
            onCancel={() => setShowCreateForm(false)}
            submitLabel="Create Job"
            isSubmitting={isCreating}
            apiError={createError}
            serverFieldErrors={createFieldErrors}
          />
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <form
          onSubmit={handleSearchSubmit}
          className="grid grid-cols-1 gap-3 md:grid-cols-12"
        >
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title, company, location..."
              aria-label="Search jobs"
              className="block w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All statuses</option>
              {APPLICATION_STATUSES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by work mode"
              value={filters.work_mode}
              onChange={(e) => handleFilterChange('work_mode', e.target.value)}
              className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All modes</option>
              {WORK_MODES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              aria-label="Filter by employment type"
              value={filters.employment_type}
              onChange={(e) => handleFilterChange('employment_type', e.target.value)}
              className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            >
              <option value="">All types</option>
              {EMPLOYMENT_TYPES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2 md:col-span-1 md:justify-end">
            <Button type="submit" variant="secondary" className="w-full px-3 py-2 text-xs">
              Search
            </Button>
          </div>
        </form>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs text-slate-500">
            <span>Filters applied</span>
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear filters</span>
            </button>
          </div>
        )}
      </section>

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 shadow-xs">
          <Spinner label="Loading your jobs..." />
        </div>
      ) : loadError ? (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <Alert variant="error" message={loadError} />
          <div>
            <Button
              variant="secondary"
              onClick={() => fetchJobs(pagination.page, filters)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Briefcase className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            {hasActiveFilters ? 'No matching jobs found' : 'No job opportunities yet'}
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
            {hasActiveFilters
              ? 'Try adjusting your search query or clearing active filters.'
              : 'Save your first target job description to track applications and prepare for resume matching.'}
          </p>
          <div className="mt-5">
            {hasActiveFilters ? (
              <Button variant="secondary" onClick={handleClearFilters}>
                Clear filters
              </Button>
            ) : (
              !showCreateForm && (
                <Button onClick={() => setShowCreateForm(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Job</span>
                </Button>
              )
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              Showing {jobs.length} of {pagination.count} job
              {pagination.count === 1 ? '' : 's'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {jobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                onDelete={(item) => {
                  setDeleteError('');
                  setJobToDelete(item);
                }}
              />
            ))}
          </div>

          {(pagination.previous || pagination.next) && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="secondary"
                disabled={!pagination.previous}
                onClick={() => fetchJobs(pagination.page - 1, filters)}
                className="px-3 py-2 text-xs"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Previous</span>
              </Button>

              <span className="text-xs font-medium text-slate-600">
                Page {pagination.page}
              </span>

              <Button
                variant="secondary"
                disabled={!pagination.next}
                onClick={() => fetchJobs(pagination.page + 1, filters)}
                className="px-3 py-2 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}

      <JobDeleteDialog
        job={jobToDelete}
        onConfirm={handleDeleteConfirm}
        onCancel={() => {
          if (!isDeleting) {
            setJobToDelete(null);
            setDeleteError('');
          }
        }}
        isDeleting={isDeleting}
        error={deleteError}
      />
    </div>
  );
}
