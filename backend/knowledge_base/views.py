from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .embeddings import EmbeddingProviderError
from .models import KnowledgeChunk, KnowledgeDocument
from .permissions import IsKnowledgeAdmin
from .retrieval import (
    RetrievalError,
    UnsupportedVectorBackendError,
    retrieve_knowledge_chunks,
)
from .serializers import (
    KnowledgeChunkPreviewSerializer,
    KnowledgeDocumentDetailSerializer,
    KnowledgeDocumentListSerializer,
    KnowledgeDocumentQuerySerializer,
    KnowledgeDocumentStatusSerializer,
    KnowledgeDocumentUploadSerializer,
    KnowledgeRetrieveRequestSerializer,
    KnowledgeRetrieveResponseSerializer,
)
from .services import (
    KnowledgeProcessingError,
    delete_knowledge_document,
    process_knowledge_document,
)


class KnowledgeDocumentPagination(PageNumberPagination):
    """Standard pagination for shared knowledge base document listings."""

    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 50


class KnowledgeChunkPagination(PageNumberPagination):
    """Pagination for chunk preview listings of a single document."""

    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class KnowledgeDocumentListCreateView(APIView):
    """Admin-only list and upload/ingest endpoint for shared knowledge documents."""

    permission_classes = [IsAuthenticated, IsKnowledgeAdmin]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        query_serializer = KnowledgeDocumentQuerySerializer(data=request.query_params)
        query_serializer.is_valid(raise_exception=True)
        filters = query_serializer.validated_data

        queryset = KnowledgeDocument.objects.select_related('created_by').all()

        if filters.get('status'):
            queryset = queryset.filter(status=filters['status'])
        if filters.get('category'):
            queryset = queryset.filter(category=filters['category'])

        search = (filters.get('search') or '').strip()
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(description__icontains=search)
                | Q(source_name__icontains=search)
                | Q(original_filename__icontains=search)
            )

        paginator = KnowledgeDocumentPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = KnowledgeDocumentListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = KnowledgeDocumentUploadSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        document = serializer.save(created_by=request.user)

        try:
            completed = process_knowledge_document(document)
        except KnowledgeProcessingError as exc:
            return Response(
                {
                    'id': str(exc.document.id) if exc.document else str(document.id),
                    'status': exc.document.status if exc.document else KnowledgeDocument.Status.FAILED,
                    'detail': exc.message,
                },
                status=exc.status_code,
            )

        return Response(
            KnowledgeDocumentDetailSerializer(completed).data,
            status=status.HTTP_201_CREATED,
        )


class KnowledgeDocumentDetailView(APIView):
    """Admin-only retrieve and delete endpoint for a specific knowledge document."""

    permission_classes = [IsAuthenticated, IsKnowledgeAdmin]

    def get_object(self, document_id):
        return get_object_or_404(
            KnowledgeDocument.objects.select_related('created_by'),
            id=document_id,
        )

    def get(self, request, document_id):
        document = self.get_object(document_id)
        return Response(
            KnowledgeDocumentDetailSerializer(document).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, document_id):
        document = get_object_or_404(KnowledgeDocument, id=document_id)
        delete_knowledge_document(document)
        return Response(status=status.HTTP_204_NO_CONTENT)


class KnowledgeDocumentChunksView(APIView):
    """Admin-only paginated chunk preview endpoint for a specific knowledge document."""

    permission_classes = [IsAuthenticated, IsKnowledgeAdmin]

    def get(self, request, document_id):
        document = get_object_or_404(KnowledgeDocument, id=document_id)
        queryset = KnowledgeChunk.objects.filter(document=document).order_by('chunk_index')
        paginator = KnowledgeChunkPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = KnowledgeChunkPreviewSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)


class KnowledgeDocumentStatusView(APIView):
    """Admin-only processing status endpoint for a specific knowledge document."""

    permission_classes = [IsAuthenticated, IsKnowledgeAdmin]

    def get(self, request, document_id):
        document = get_object_or_404(KnowledgeDocument, id=document_id)
        return Response(
            KnowledgeDocumentStatusSerializer(document).data,
            status=status.HTTP_200_OK,
        )


class KnowledgeDocumentReprocessView(APIView):
    """Admin-only endpoint to reprocess an existing knowledge document cleanly."""

    permission_classes = [IsAuthenticated, IsKnowledgeAdmin]

    def post(self, request, document_id):
        document = get_object_or_404(KnowledgeDocument, id=document_id)

        try:
            completed = process_knowledge_document(document)
        except KnowledgeProcessingError as exc:
            return Response(
                {
                    'id': str(exc.document.id) if exc.document else str(document.id),
                    'status': exc.document.status if exc.document else KnowledgeDocument.Status.FAILED,
                    'detail': exc.message,
                },
                status=exc.status_code,
            )

        return Response(
            KnowledgeDocumentDetailSerializer(completed).data,
            status=status.HTTP_200_OK,
        )


class KnowledgeRetrieveView(APIView):
    """Authenticated semantic retrieval endpoint over shared COMPLETED knowledge documents."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = KnowledgeRetrieveRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        params = serializer.validated_data

        try:
            payload = retrieve_knowledge_chunks(
                query=params['query'],
                top_k=params.get('top_k', 5),
                document_id=params.get('document_id'),
                category=params.get('category') or None,
                file_type=params.get('file_type') or None,
            )
        except UnsupportedVectorBackendError as exc:
            return Response({'detail': exc.message}, status=exc.status_code)
        except RetrievalError as exc:
            return Response({'detail': exc.message}, status=exc.status_code)
        except EmbeddingProviderError as exc:
            return Response(
                {'detail': 'Embedding service failed. Please try again later.'},
                status=exc.status_code,
            )

        return Response(
            KnowledgeRetrieveResponseSerializer(payload).data,
            status=status.HTTP_200_OK,
        )
