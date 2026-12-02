import uuid
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from pgvector.django import VectorField


DEFAULT_VECTOR_DIMENSIONS = 1536


def knowledge_document_upload_path(instance, filename):
    """Generate a non-predictable storage path without exposing user-supplied paths."""
    ext = Path(filename or '').suffix.lower() or '.bin'
    return f'knowledge_base/{uuid.uuid4()}{ext}'


class KnowledgeDocument(models.Model):
    """Shared career knowledge document uploaded by an administrator for RAG ingestion."""

    class Category(models.TextChoices):
        PROGRAMMING_CONCEPTS = 'PROGRAMMING_CONCEPTS', 'Programming Concepts'
        TECHNICAL_SKILLS = 'TECHNICAL_SKILLS', 'Technical Skills'
        CAREER_GUIDANCE = 'CAREER_GUIDANCE', 'Career Guidance'
        INTERVIEW_PREP = 'INTERVIEW_PREP', 'Interview Preparation'
        JOB_ROLES = 'JOB_ROLES', 'Job Roles'
        INDUSTRY_KNOWLEDGE = 'INDUSTRY_KNOWLEDGE', 'Industry Knowledge'
        GENERAL = 'GENERAL', 'General'

    class FileType(models.TextChoices):
        PDF = 'PDF', 'PDF'
        DOCX = 'DOCX', 'DOCX'
        TXT = 'TXT', 'TXT'

    class Status(models.TextChoices):
        PENDING = 'PENDING', 'Pending'
        PROCESSING = 'PROCESSING', 'Processing'
        COMPLETED = 'COMPLETED', 'Completed'
        FAILED = 'FAILED', 'Failed'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, default='')
    category = models.CharField(
        max_length=50,
        choices=Category.choices,
        default=Category.GENERAL,
        db_index=True,
    )
    source_name = models.CharField(max_length=255, blank=True, default='')
    source_url = models.URLField(max_length=500, blank=True, default='')
    file = models.FileField(upload_to=knowledge_document_upload_path)
    original_filename = models.CharField(max_length=255)
    file_size = models.PositiveIntegerField()
    file_hash = models.CharField(max_length=64, unique=True)
    file_type = models.CharField(max_length=10, choices=FileType.choices)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
        db_index=True,
    )
    total_chunks = models.PositiveIntegerField(default=0)
    embedding_model = models.CharField(max_length=100, blank=True, default='')
    embedding_dimensions = models.PositiveIntegerField(null=True, blank=True)
    text_truncated = models.BooleanField(default=False)
    processing_token = models.UUIDField(null=True, blank=True, editable=False)
    processing_started_at = models.DateTimeField(null=True, blank=True, db_index=True)
    error_message = models.TextField(blank=True, default='')
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='uploaded_knowledge_documents',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['status', '-created_at'], name='kb_doc_status_created_idx'),
            models.Index(fields=['category', '-created_at'], name='kb_doc_cat_created_idx'),
        ]

    def __str__(self):
        return f'{self.title} ({self.file_type} - {self.status})'


class KnowledgeChunk(models.Model):
    """Normalized text chunk and its pgvector embedding belonging to a KnowledgeDocument."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    document = models.ForeignKey(
        KnowledgeDocument,
        on_delete=models.CASCADE,
        related_name='chunks',
    )
    chunk_index = models.PositiveIntegerField()
    content = models.TextField()
    content_hash = models.CharField(max_length=64, db_index=True)
    token_count = models.PositiveIntegerField()
    embedding_model = models.CharField(max_length=100)
    embedding_dimensions = models.PositiveIntegerField(default=DEFAULT_VECTOR_DIMENSIONS)
    embedding = VectorField(dimensions=DEFAULT_VECTOR_DIMENSIONS)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['document', 'chunk_index']
        constraints = [
            models.UniqueConstraint(
                fields=['document', 'chunk_index'],
                name='unique_kb_chunk_index_per_document',
            ),
        ]
        indexes = [
            models.Index(fields=['document', 'chunk_index'], name='kb_chunk_doc_idx'),
            models.Index(
                fields=['embedding_model', 'embedding_dimensions'],
                name='kb_chunk_model_dim_idx',
            ),
        ]

    def clean(self):
        super().clean()
        if self.embedding_dimensions != DEFAULT_VECTOR_DIMENSIONS:
            raise ValidationError(
                {
                    'embedding_dimensions': (
                        f'Vector column expects {DEFAULT_VECTOR_DIMENSIONS} dimensions, '
                        f'got {self.embedding_dimensions}.'
                    )
                }
            )
        if self.embedding is not None and len(self.embedding) != self.embedding_dimensions:
            raise ValidationError(
                {
                    'embedding': (
                        f'Embedding length {len(self.embedding)} does not match '
                        f'embedding_dimensions={self.embedding_dimensions}.'
                    )
                }
            )

    def __str__(self):
        return f'{self.document_id} [chunk {self.chunk_index}]'
