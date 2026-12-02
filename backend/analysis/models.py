import uuid

from django.conf import settings
from django.db import models


class ResumeExtraction(models.Model):
    """Caches normalized extracted text for an uploaded Resume file version."""

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        COMPLETED = 'COMPLETED', 'Completed'
        FAILED = 'FAILED', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    resume = models.OneToOneField(
        'resumes.Resume',
        on_delete=models.CASCADE,
        related_name='extraction',
    )
    source_file_hash = models.CharField(max_length=64, blank=True, default='')
    extracted_text = models.TextField(blank=True, default='')
    char_count = models.PositiveIntegerField(default=0)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    error_message = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']

    def __str__(self):
        return f'Extraction for {self.resume_id} ({self.status})'


class ResumeAnalysis(models.Model):
    """Stores an AI-assisted comparison between a user's Resume and Job."""

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSING = 'PROCESSING', 'Processing'
        COMPLETED = 'COMPLETED', 'Completed'
        FAILED = 'FAILED', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='resume_analyses',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='analyses',
    )
    job = models.ForeignKey(
        'jobs.Job',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='analyses',
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    match_score = models.FloatField(null=True, blank=True)
    score_breakdown = models.JSONField(default=dict, blank=True)
    comparison_result = models.JSONField(default=dict, blank=True)
    ai_feedback = models.JSONField(default=dict, blank=True)
    resume_snapshot = models.JSONField(default=dict, blank=True)
    job_snapshot = models.JSONField(default=dict, blank=True)
    provider_name = models.CharField(max_length=50, blank=True, default='')
    error_message = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'resume analysis'
        verbose_name_plural = 'resume analyses'
        indexes = [
            models.Index(
                fields=['user', '-created_at'],
                name='analysis_user_created_idx',
            ),
            models.Index(
                fields=['user', 'status'],
                name='analysis_user_status_idx',
            ),
        ]

    def __str__(self):
        return f'Analysis {self.id} ({self.status})'
