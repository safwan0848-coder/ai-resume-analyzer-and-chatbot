from django.contrib import admin

from .models import ResumeAnalysis, ResumeExtraction


@admin.register(ResumeExtraction)
class ResumeExtractionAdmin(admin.ModelAdmin):
    list_display = ('id', 'resume', 'status', 'char_count', 'updated_at')
    list_filter = ('status', 'updated_at')
    readonly_fields = ('id', 'source_file_hash', 'char_count', 'created_at', 'updated_at')


@admin.register(ResumeAnalysis)
class ResumeAnalysisAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'status',
        'match_score',
        'provider_name',
        'created_at',
    )
    list_filter = ('status', 'provider_name', 'created_at')
    search_fields = ('user__email',)
    readonly_fields = ('id', 'created_at', 'updated_at')
