import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Briefcase,
  CheckCircle2,
  GraduationCap,
  Lightbulb,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import Alert from '../../components/common/Alert';
import Button from '../../components/common/Button';
import Spinner from '../../components/common/Spinner';
import { analysisService } from '../../services/analysisService';
import {
  ALIGNMENT_STATUS_BADGES,
  COMPONENT_LABELS,
  formatAnalysisDate,
} from '../../utils/analysisUtils';
import { parseApiError } from '../../utils/errorHandler';

export default function AnalysisDetail() {
  const { id } = useParams();

  const [analysis, setAnalysis] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function loadDetail() {
      try {
        const data = await analysisService.getAnalysis(id);
        if (!cancelled) {
          setAnalysis(data);
        }
      } catch (error) {
        if (!cancelled) {
          const parsed = parseApiError(error, 'Analysis report not found.');
          setLoadError(parsed.message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadDetail();

    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleRetry() {
    setRetryError('');
    setIsRetrying(true);
    try {
      const updated = await analysisService.retryAnalysis(id);
      setAnalysis(updated);
    } catch (error) {
      const parsed = parseApiError(error, 'Retry failed.');
      setRetryError(parsed.message);
    } finally {
      setIsRetrying(false);
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white py-14 shadow-xs">
        <Spinner label="Loading analysis report..." />
      </div>
    );
  }

  if (loadError || !analysis) {
    return (
      <div className="space-y-4">
        <Link
          to="/analyses"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Analysis History</span>
        </Link>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <Alert variant="error" message={loadError || 'Analysis report not found.'} />
        </div>
      </div>
    );
  }

  const comparison = analysis.comparison_result || {};
  const feedback = analysis.ai_feedback || {};
  const breakdown = analysis.score_breakdown || {};
  const matchedSkills = comparison.matched_skills || [];
  const missingRequired = comparison.missing_required_skills || [];
  const matchedPreferred = comparison.matched_preferred_skills || [];
  const missingPreferred = comparison.missing_preferred_skills || [];
  const expAlign = comparison.experience_alignment || {};
  const eduAlign = comparison.education_alignment || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-1">
          <Link
            to="/analyses"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Analysis History</span>
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {analysis.job_snapshot?.title || 'Analysis Report'}
            {analysis.job_snapshot?.company_name
              ? ` — ${analysis.job_snapshot.company_name}`
              : ''}
          </h1>
          <p className="text-sm text-slate-600">
            Resume: <span className="font-medium">{analysis.resume_snapshot?.title}</span>{' '}
            &bull; Generated {formatAnalysisDate(analysis.created_at, true)}
          </p>
        </div>

        {analysis.status === 'FAILED' && analysis.can_retry && (
          <Button onClick={handleRetry} isLoading={isRetrying}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{isRetrying ? 'Retrying...' : 'Retry Analysis'}</span>
          </Button>
        )}
      </div>

      {retryError && <Alert variant="error" message={retryError} />}

      {analysis.status === 'FAILED' ? (
        <div className="rounded-2xl border border-red-200 bg-white p-6 shadow-xs">
          <Alert
            variant="error"
            message={
              analysis.error_message || 'This analysis failed to complete.'
            }
          />
        </div>
      ) : (
        <>
          {/* 1. Overall Match Score & Component Breakdown */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Estimated Compatibility Indicator
              </p>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-4xl font-bold text-slate-900">
                  {analysis.match_score !== null && analysis.match_score !== undefined
                    ? `${analysis.match_score}%`
                    : 'N/A'}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-500">
                This score is an estimated compatibility indicator based on extracted
                skills, experience, and qualifications — not a probability of getting hired.
              </p>
              {feedback.summary && (
                <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-700">
                  {feedback.summary}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
              <h2 className="text-base font-semibold text-slate-900">
                Deterministic Score Breakdown
              </h2>
              <div className="mt-4 space-y-3">
                {Object.entries(COMPONENT_LABELS).map(([key, label]) => {
                  const comp = breakdown[key] || { status: 'UNKNOWN', score: null };
                  const badgeStyle =
                    ALIGNMENT_STATUS_BADGES[comp.status] ||
                    ALIGNMENT_STATUS_BADGES.UNKNOWN;
                  const pct =
                    comp.score !== null && comp.score !== undefined
                      ? `${Math.round(comp.score * 100)}%`
                      : 'Excluded (Unknown)';

                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-2.5 text-sm"
                    >
                      <span className="font-medium text-slate-800">{label}</span>
                      <div className="flex items-center gap-2.5">
                        <span className="text-xs font-medium text-slate-600">{pct}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
                        >
                          {comp.status}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 2, 3, 4. Skills Comparison */}
          <section className="grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Matched Skills ({matchedSkills.length})</span>
              </h2>
              {matchedSkills.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No matched required skills identified.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {matchedSkills.map((item) => (
                    <li
                      key={item.skill}
                      className="rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-emerald-900">
                        <span>{item.skill}</span>
                        <span className="rounded bg-white px-1.5 py-0.5 text-[11px]">
                          {item.evidence_level}
                        </span>
                      </div>
                      {item.evidence && (
                        <p className="mt-1 text-emerald-800">{item.evidence}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <AlertCircle className="h-4 w-4 text-red-600" aria-hidden="true" />
                <span>Missing Required Skills ({missingRequired.length})</span>
              </h2>
              {missingRequired.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No missing required skills detected.</p>
              ) : (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {missingRequired.map((item) => (
                    <span
                      key={item.skill}
                      className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-800"
                    >
                      {item.skill}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Award className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <span>Preferred Skills</span>
              </h2>
              {matchedPreferred.length === 0 && missingPreferred.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">
                  No separate preferred skills listed in the job posting.
                </p>
              ) : (
                <div className="mt-3 space-y-2 text-xs">
                  {matchedPreferred.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {matchedPreferred.map((m) => (
                        <span
                          key={m.skill}
                          className="rounded-lg bg-emerald-50 px-2 py-1 font-medium text-emerald-700"
                        >
                          {m.skill}
                        </span>
                      ))}
                    </div>
                  )}
                  {missingPreferred.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {missingPreferred.map((m) => (
                        <span
                          key={m.skill}
                          className="rounded-lg bg-slate-100 px-2 py-1 font-medium text-slate-700"
                        >
                          Missing: {m.skill}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* 5 & 6. Experience and Education Comparison */}
          <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Briefcase className="h-4 w-4 text-slate-600" aria-hidden="true" />
                <span>Experience Comparison</span>
              </h2>
              <p className="mt-2 text-sm text-slate-700">
                {expAlign.note || 'Experience alignment details not available.'}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <GraduationCap className="h-4 w-4 text-slate-600" aria-hidden="true" />
                <span>Education Comparison</span>
              </h2>
              <p className="mt-2 text-sm text-slate-700">
                {eduAlign.note || 'Education alignment details not available.'}
              </p>
            </div>
          </section>

          {/* 7 & 8. Resume Strengths & Improvement Suggestions */}
          <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <span>Resume Strengths</span>
              </h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                {(feedback.strengths || []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Lightbulb className="h-4 w-4 text-amber-500" aria-hidden="true" />
                <span>Improvement Suggestions</span>
              </h2>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                {(feedback.improvement_suggestions || []).map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
              {Array.isArray(feedback.recommended_skills_to_learn) &&
                feedback.recommended_skills_to_learn.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <p className="text-xs font-semibold text-slate-500">
                      Recommended Skills to Highlight or Learn
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {feedback.recommended_skills_to_learn.map((skill) => (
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
            </div>
          </section>

          {/* 9. Evidence & Explanations */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Evidence &amp; Explanations
            </h2>
            {Array.isArray(feedback.evidence) && feedback.evidence.length > 0 ? (
              <div className="mt-3 space-y-3">
                {feedback.evidence.map((ev, idx) => {
                  const vStatus = ev.verification_status;
                  const badgeClass =
                    vStatus === 'EXACT_QUOTE'
                      ? 'bg-emerald-50 text-emerald-700'
                      : vStatus === 'PARAPHRASED'
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'bg-amber-50 text-amber-700';
                  const badgeLabel =
                    vStatus === 'EXACT_QUOTE'
                      ? 'Exact Quote'
                      : vStatus === 'PARAPHRASED'
                        ? 'Paraphrased'
                        : vStatus === 'UNVERIFIED'
                          ? 'Unverified'
                          : null;

                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900">{ev.claim}</p>
                        {badgeLabel && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                          >
                            {badgeLabel}
                          </span>
                        )}
                      </div>
                      {ev.resume_evidence && (
                        <p className="mt-1 text-xs text-slate-600">
                          <strong>Resume:</strong> {ev.resume_evidence}
                        </p>
                      )}
                      {ev.job_requirement && (
                        <p className="mt-0.5 text-xs text-slate-600">
                          <strong>Job Requirement:</strong> {ev.job_requirement}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                No additional evidence snippets were generated.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
