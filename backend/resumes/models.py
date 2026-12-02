import uuid
from pathlib import Path

from django.conf import settings
from django.db import models


def resume_upload_to(instance, filename):
    """Generate a safe, collision-free storage path scoped to the owning user."""
    ext = Path(filename).suffix.lower()
    if ext not in {'.pdf', '.docx'}:
        ext = f'.{instance.file_type.lower()}' if instance.file_type else ''
    safe_filename = f'{uuid.uuid4().hex}{ext}'
    return f'resumes/{instance.user_id}/{safe_filename}'


class Resume(models.Model):
    """Stores an authenticated user's uploaded resume file and metadata."""

    class FileType(models.TextChoices):
        PDF = 'PDF', 'PDF'
        DOCX = 'DOCX', 'DOCX'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='resumes',
    )
    title = models.CharField(max_length=255)
    file = models.FileField(upload_to=resume_upload_to, max_length=500)
    original_filename = models.CharField(max_length=255)
    file_type = models.CharField(max_length=10, choices=FileType.choices)
    file_size = models.PositiveBigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', '-created_at'], name='resumes_user_created_idx'),
        ]

    def __str__(self):
        return f'{self.title} ({self.file_type})'
