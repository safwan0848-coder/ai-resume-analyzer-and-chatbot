from django.contrib import admin

from .models import KnowledgeChunk, KnowledgeDocument
from .services import delete_knowledge_document


@admin.register(KnowledgeDocument)
class KnowledgeDocumentAdmin(admin.ModelAdmin):
    list_display = (
        'title',
        'category',
        'file_type',
        'status',
        'total_chunks',
        'created_at',
    )
    list_filter = ('status', 'category', 'file_type', 'text_truncated', 'created_at')
    search_fields = ('title', 'original_filename', 'source_name', 'file_hash')
    exclude = ('processing_token',)
    readonly_fields = (
        'id',
        'title',
        'description',
        'category',
        'source_name',
        'source_url',
        'file',
        'original_filename',
        'file_size',
        'file_hash',
        'file_type',
        'status',
        'total_chunks',
        'embedding_model',
        'embedding_dimensions',
        'text_truncated',
        'processing_started_at',
        'error_message',
        'created_by',
        'created_at',
        'updated_at',
    )
    ordering = ('-created_at',)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def delete_model(self, request, obj):
        delete_knowledge_document(obj)

    def delete_queryset(self, request, queryset):
        for obj in queryset:
            delete_knowledge_document(obj)


@admin.register(KnowledgeChunk)
class KnowledgeChunkAdmin(admin.ModelAdmin):
    list_display = (
        'document',
        'chunk_index',
        'token_count',
        'embedding_model',
        'embedding_dimensions',
        'created_at',
    )
    list_filter = ('embedding_model', 'embedding_dimensions', 'created_at')
    search_fields = ('document__title', 'content', 'content_hash')
    exclude = ('embedding',)
    readonly_fields = (
        'id',
        'document',
        'chunk_index',
        'content',
        'content_hash',
        'token_count',
        'embedding_model',
        'embedding_dimensions',
        'created_at',
    )
    ordering = ('document', 'chunk_index')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
