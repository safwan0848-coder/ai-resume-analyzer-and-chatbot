from django.contrib import admin

from .models import Job


@admin.register(Job)
class JobAdmin(admin.ModelAdmin):
    """Django Admin configuration for user job listings."""

    list_display = (
        'title',
        'company_name',
        'user',
        'employment_type',
        'work_mode',
        'status',
        'created_at',
    )
    list_filter = ('status', 'work_mode', 'employment_type', 'created_at')
    search_fields = ('title', 'company_name', 'location', 'user__email')
    readonly_fields = ('id', 'created_at', 'updated_at')
    ordering = ('-created_at',)
