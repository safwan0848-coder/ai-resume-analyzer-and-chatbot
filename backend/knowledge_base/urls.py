from django.urls import path

from .views import (
    KnowledgeDocumentChunksView,
    KnowledgeDocumentDetailView,
    KnowledgeDocumentListCreateView,
    KnowledgeDocumentReprocessView,
    KnowledgeDocumentStatusView,
)

urlpatterns = [
    path('', KnowledgeDocumentListCreateView.as_view(), name='knowledge-document-list-create'),
    path('<uuid:document_id>/', KnowledgeDocumentDetailView.as_view(), name='knowledge-document-detail'),
    path('<uuid:document_id>/chunks/', KnowledgeDocumentChunksView.as_view(), name='knowledge-document-chunks'),
    path('<uuid:document_id>/status/', KnowledgeDocumentStatusView.as_view(), name='knowledge-document-status'),
    path('<uuid:document_id>/reprocess/', KnowledgeDocumentReprocessView.as_view(), name='knowledge-document-reprocess'),
]
