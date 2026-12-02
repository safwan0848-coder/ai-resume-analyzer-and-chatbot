import { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import { analysisService } from '../../services/analysisService';
import {
  ANALYSIS_STATUS_BADGES,
  formatAnalysisDate,
} from '../../utils/analysisUtils';
import { parseApiError } from '../../utils/errorHandler';

export default function AnalysisHistory() {
  const navigate = useNavigate();

  const [analyses, setAnalyses] = useState([]);
  const [pagination, setPagination] = useState({
    count: 0,
    next: null,
    previous: null,
    page: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [retryingId, setRetryingId] = useState(null);

  const fetchAnalyses = useCallback(async (page = 1) => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await analysisService.listAnalyses({ page });
      setAnalyses(Array.isArray(data.results) ? data.results : []);
      setPagination({
        count: data.count ?? 0,
        next: data.next ?? null,
        previous: data.previous ?? null,
        page,
      });
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to load analysis history.');
      setLoadError(parsed.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        const data = await analysisService.listAnalyses({ page: 1 });
        if (!cancelled) {
          setAnalyses(Array.isArray(data.results) ? data.results : []);
          setPagination({
            count: data.count ?? 0,
            next: data.next ?? null,
            previous: data.previous ?? null,
            page: 1,
          });
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Failed to load analysis history.');
          setLoadError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadInitial();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleRetry(analysisId) {
    setActionError('');
    setRetryingId(analysisId);
    try {
      const retried = await analysisService.retryAnalysis(analysisId);
      navigate(`/analyses/${retried.id}`);
    } catch (error) {
      const parsed = parseApiError(error, 'Failed to retry analysis.');
      setActionError(parsed.message);
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Resume Analyses
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review compatibility reports, missing skills, and improvement recommendations.
          </p>
        </div>

        <Link
          to="/analyses/new"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Analysis</span>
        </Link>
      </div>

      {actionError && <Alert variant="error" message={actionError} />}

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 shadow-xs">
          <Spinner label="Loading analysis history..." />
        </div>
      ) : loadError ? (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <Alert variant="error" message={loadError} />
          <Button
            variant="secondary"
            onClick={() => fetchAnalyses(pagination.page)}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      ) : analyses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No resume analyses yet
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
            Compare one of your uploaded resumes against a target job description to
            see matched skills and improvement tips.
          </p>
          <div className="mt-5">
            <Link
              to="/analyses/new"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Run Your First Analysis</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-3">
            {analyses.map((item) => {
              const badgeStyle =
                ANALYSIS_STATUS_BADGES[item.status] || ANALYSIS_STATUS_BADGES.PENDING;
              const jobTitle = item.job_snapshot?.title || 'Job Opportunity';
              const company = item.job_snapshot?.company_name || '';
              const resumeTitle = item.resume_snapshot?.title || 'Resume';

              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link
                        to={`/analyses/${item.id}`}
                        className="truncate text-base font-semibold text-slate-900 hover:text-indigo-700"
                      >
                        {jobTitle}
                        {company ? ` — ${company}` : ''}
                      </Link>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
                      >
                        {item.status}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600">
                      Resume: <span className="font-medium">{resumeTitle}</span> &bull;{' '}
                      {formatAnalysisDate(item.created_at, true)}
                    </p>

                    {item.error_message && (
                      <p className="text-xs text-red-600">{item.error_message}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {item.match_score !== null && item.match_score !== undefined && (
                      <div className="rounded-xl bg-indigo-50 px-3 py-1.5 text-center">
                        <p className="text-xs font-medium text-indigo-700">Compatibility</p>
                        <p className="text-lg font-bold text-indigo-900">
                          {item.match_score}%
                        </p>
                      </div>
                    )}

                    <Link
                      to={`/analyses/${item.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>View Report</span>
                    </Link>

                    {item.status === 'FAILED' && (
                      <Button
                        variant="secondary"
                        onClick={() => handleRetry(item.id)}
                        isLoading={retryingId === item.id}
                        className="px-3 py-2 text-xs"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retry</span>
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {(pagination.previous || pagination.next) && (
            <div className="flex items-center justify-between pt-2">
              <Button
                variant="secondary"
                disabled={!pagination.previous}
                onClick={() => fetchAnalyses(pagination.page - 1)}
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
                onClick={() => fetchAnalyses(pagination.page + 1)}
                className="px-3 py-2 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
