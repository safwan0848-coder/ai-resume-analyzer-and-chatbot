from django.db import transaction

from .extractors import ExtractionError, compute_sha256, get_or_extract_resume_text
from .grounding import ground_ai_feedback
from .models import ResumeAnalysis
from .providers import LLMProviderError, get_llm_provider
from .scoring import compute_deterministic_match


class AnalysisExecutionError(Exception):
    """Raised when analysis execution fails after persisting FAILED state."""

    def __init__(self, analysis, message, status_code):
        super().__init__(message)
        self.analysis = analysis
        self.message = message
        self.status_code = status_code


def build_resume_snapshot(resume, file_hash=''):
    """Create an immutable metadata snapshot of the analyzed Resume."""
    return {
        'id': str(resume.id),
        'title': resume.title,
        'original_filename': resume.original_filename,
        'file_type': resume.file_type,
        'file_hash': file_hash,
    }


def build_job_snapshot(job):
    """Create an immutable snapshot of the analyzed Job."""
    return {
        'id': str(job.id),
        'title': job.title,
        'company_name': job.company_name,
        'description': job.description,
        'skills': list(job.skills or []),
    }


def execute_resume_analysis(analysis, resume, job, provider=None):
    """
    Execute synchronous resume-versus-job analysis and persist COMPLETED or FAILED
    results with immutable snapshots.
    """
    if provider is None:
        provider = get_llm_provider()

    file_hash = ''
    try:
        with resume.file.open('rb') as handle:
            file_hash = compute_sha256(handle)
    except (FileNotFoundError, OSError):
        file_hash = ''

    with transaction.atomic():
        analysis.resume = resume
        analysis.job = job
        analysis.status = ResumeAnalysis.Status.PROCESSING
        analysis.provider_name = provider.provider_name
        analysis.resume_snapshot = build_resume_snapshot(resume, file_hash=file_hash)
        analysis.job_snapshot = build_job_snapshot(job)
        analysis.error_message = ''
        analysis.save()

    try:
        extraction = get_or_extract_resume_text(resume)
        analysis.resume_snapshot = build_resume_snapshot(
            resume,
            file_hash=extraction.source_file_hash,
        )

        resume_profile = provider.extract_resume_profile(extraction.extracted_text)
        job_requirements = provider.extract_job_requirements(
            job.title,
            job.description,
            job.skills,
        )
        match_score, score_breakdown, comparison_result = compute_deterministic_match(
            resume_profile,
            job_requirements,
            job_skills=job.skills,
        )
        raw_feedback = provider.generate_feedback(
            comparison_result,
            match_score,
            job.title,
        )
        ai_feedback = ground_ai_feedback(raw_feedback, extraction.extracted_text)
    except ExtractionError as exc:
        analysis.status = ResumeAnalysis.Status.FAILED
        analysis.error_message = str(exc)
        analysis.save(update_fields=['status', 'error_message', 'resume_snapshot', 'updated_at'])
        raise AnalysisExecutionError(analysis, str(exc), 400) from exc
    except LLMProviderError as exc:
        analysis.status = ResumeAnalysis.Status.FAILED
        analysis.error_message = str(exc)
        analysis.save(update_fields=['status', 'error_message', 'resume_snapshot', 'updated_at'])
        raise AnalysisExecutionError(analysis, str(exc), 502) from exc

    with transaction.atomic():
        analysis.status = ResumeAnalysis.Status.COMPLETED
        analysis.match_score = match_score
        analysis.score_breakdown = score_breakdown
        analysis.comparison_result = comparison_result
        analysis.ai_feedback = ai_feedback
        analysis.error_message = ''
        analysis.save()

    return analysis
