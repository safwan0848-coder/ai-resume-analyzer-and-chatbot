import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  FileText,
  Info,
  Sparkles,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import { analysisService } from '../../services/analysisService';
import { jobService } from '../../services/jobService';
import { resumeService } from '../../services/resumeService';
import { parseApiError } from '../../utils/errorHandler';

export default function AnalysisCreate() {
  const navigate = useNavigate();

  const [resumes, setResumes] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');

  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [optionsError, setOptionsError] = useState('');

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    let cancelled = false;

    async function loadOptions() {
      try {
        const [resumeData, jobData] = await Promise.all([
          resumeService.listResumes({ page: 1 }),
          jobService.listJobs({ page: 1 }),
        ]);
        if (!cancelled) {
          const resumeItems = Array.isArray(resumeData.results) ? resumeData.results : [];
          const jobItems = Array.isArray(jobData.results) ? jobData.results : [];
          setResumes(resumeItems);
          setJobs(jobItems);
          if (resumeItems.length > 0) {
            setSelectedResumeId(resumeItems[0].id);
          }
          if (jobItems.length > 0) {
            setSelectedJobId(jobItems[0].id);
          }
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Failed to load resumes and jobs.');
          setOptionsError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingOptions(false);
        }
      }
    }

    loadOptions();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (isAnalyzing) {
      return;
    }

    const errors = {};
    if (!selectedResumeId) {
      errors.resume_id = 'Please select a resume.';
    }
    if (!selectedJobId) {
      errors.job_id = 'Please select a job opportunity.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError('');
    setIsAnalyzing(true);

    try {
      const created = await analysisService.createAnalysis({
        resume_id: selectedResumeId,
        job_id: selectedJobId,
      });
      navigate(`/analyses/${created.id}`, { replace: true });
    } catch (error) {
      const parsed = parseApiError(
        error,
        'Analysis could not be completed. Please try again.',
      );
      setSubmitError(parsed.message);
      setFieldErrors(parsed.fieldErrors);
      setIsAnalyzing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          to="/analyses"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Analysis History</span>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          New AI Resume Analysis
        </h1>
        <p className="text-sm text-slate-600">
          Compare one of your uploaded resumes against a target job description.
        </p>
      </div>

      {isLoadingOptions ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 shadow-xs">
          <Spinner label="Loading your resumes and jobs..." />
        </div>
      ) : optionsError ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <Alert variant="error" message={optionsError} />
        </div>
      ) : resumes.length === 0 || jobs.length === 0 ? (
        <div className="space-y-4 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs">
          <Sparkles className="mx-auto h-10 w-10 text-indigo-600" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              {resumes.length === 0
                ? 'Upload a resume before running an analysis'
                : 'Add a job opportunity before running an analysis'}
            </h2>
            <p className="text-sm text-slate-600">
              You need at least one uploaded resume and one saved job description.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {resumes.length === 0 && (
              <Link
                to="/resumes"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Go to My Resumes</span>
              </Link>
            )}
            {jobs.length === 0 && (
              <Link
                to="/jobs"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Briefcase className="h-4 w-4" aria-hidden="true" />
                <span>Go to Jobs</span>
              </Link>
            )}
          </div>
        </div>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            {submitError && <Alert variant="error" message={submitError} />}

            <div className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              <p>
                <strong>Privacy notice:</strong> Extracted text from your selected
                resume and the selected job description will be sent to the configured
                external AI provider solely to generate this analysis.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="analysis-resume-select"
                className="block text-sm font-medium text-slate-800"
              >
                Select Resume <span className="text-indigo-600">*</span>
              </label>
              <select
                id="analysis-resume-select"
                value={selectedResumeId}
                onChange={(e) => {
                  setSelectedResumeId(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, resume_id: '' }));
                }}
                disabled={isAnalyzing}
                className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                {resumes.map((resume) => (
                  <option key={resume.id} value={resume.id}>
                    {resume.title} ({resume.original_filename} &bull; {resume.file_type})
                  </option>
                ))}
              </select>
              {fieldErrors.resume_id && (
                <p className="text-xs font-medium text-red-600">
                  {fieldErrors.resume_id}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="analysis-job-select"
                className="block text-sm font-medium text-slate-800"
              >
                Select Target Job <span className="text-indigo-600">*</span>
              </label>
              <select
                id="analysis-job-select"
                value={selectedJobId}
                onChange={(e) => {
                  setSelectedJobId(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, job_id: '' }));
                }}
                disabled={isAnalyzing}
                className="block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title} — {job.company_name}
                  </option>
                ))}
              </select>
              {fieldErrors.job_id && (
                <p className="text-xs font-medium text-red-600">
                  {fieldErrors.job_id}
                </p>
              )}
            </div>

            {isAnalyzing && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <Spinner label="Extracting resume text and analyzing compatibility with AI..." />
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <Link
                to="/analyses"
                className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </Link>
              <Button type="submit" isLoading={isAnalyzing}>
                {!isAnalyzing && <Sparkles className="h-4 w-4" aria-hidden="true" />}
                <span>{isAnalyzing ? 'Analyzing...' : 'Start Analysis'}</span>
              </Button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
