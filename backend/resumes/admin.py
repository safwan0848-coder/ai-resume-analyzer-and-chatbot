from django.contrib import admin

from .models import Resume


@admin.register(Resume)
class ResumeAdmin(admin.ModelAdmin):
    """Django Admin configuration for uploaded resumes."""

    list_display = (
        'title',
        'user',
        'original_filename',
        'file_type',
        'file_size',
        'created_at',
        'updated_at',
    )
    list_filter = ('file_type', 'created_at')
    search_fields = ('title', 'original_filename', 'user__email')
    readonly_fields = (
        'id',
        'original_filename',
        'file_type',
        'file_size',
        'created_at',
        'updated_at',
    )
    ordering = ('-created_at',)
