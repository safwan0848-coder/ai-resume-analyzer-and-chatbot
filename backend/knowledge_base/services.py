import logging
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .chunking import chunk_text
from .embeddings import (
    EmbeddingProviderError,
    get_embedding_provider,
    validate_embedding_vector,
)
from .extractors import (
    KnowledgeExtractionError,
    extract_text_from_knowledge_document,
)
from .models import DEFAULT_VECTOR_DIMENSIONS, KnowledgeChunk, KnowledgeDocument

logger = logging.getLogger(__name__)


class KnowledgeProcessingError(Exception):
    """Raised when knowledge document ingestion fails with a safe, user-facing message."""

    def __init__(self, message, document=None, status_code=422):
        super().__init__(message)
        self.message = message
        self.document = document
        self.status_code = status_code


DEFAULT_PROCESSING_TIMEOUT_SECONDS = 900


def get_processing_timeout_seconds():
    """Return the configured conservative processing timeout in seconds (>= 1)."""
    raw = getattr(
        settings,
        'KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS',
        DEFAULT_PROCESSING_TIMEOUT_SECONDS,
    )
    return max(1, int(raw))


def _claim_document_for_processing(document):
    """
    Atomically claim a KnowledgeDocument for processing using a unique claim token.

    Transitions PENDING, COMPLETED, FAILED, or expired PROCESSING documents
    (where processing_started_at <= now - timeout) into PROCESSING with a fresh
    processing_token and processing_started_at timestamp.
    """
    now = timezone.now()
    stale_cutoff = now - timedelta(seconds=get_processing_timeout_seconds())
    claim_token = uuid.uuid4()

    claim_filter = Q(
        status__in=[
            KnowledgeDocument.Status.PENDING,
            KnowledgeDocument.Status.COMPLETED,
            KnowledgeDocument.Status.FAILED,
        ]
    ) | Q(
        status=KnowledgeDocument.Status.PROCESSING,
        processing_started_at__isnull=False,
        processing_started_at__lte=stale_cutoff,
    )

    claimed = (
        KnowledgeDocument.objects.filter(pk=document.pk)
        .filter(claim_filter)
        .update(
            status=KnowledgeDocument.Status.PROCESSING,
            processing_token=claim_token,
            processing_started_at=now,
            error_message='',
            updated_at=now,
        )
    )
    if claimed == 0:
        if not KnowledgeDocument.objects.filter(pk=document.pk).exists():
            raise KnowledgeProcessingError(
                'Knowledge document no longer exists.',
                status_code=404,
            )
        raise KnowledgeProcessingError(
            'This document is currently being processed by another request.',
            document=document,
            status_code=409,
        )

    document.status = KnowledgeDocument.Status.PROCESSING
    document.processing_token = claim_token
    document.processing_started_at = now
    document.error_message = ''
    return claim_token


def _mark_document_failed(document_id, claim_token, safe_message):
    """Mark document FAILED and clear claim fields only if this attempt still owns the token."""
    KnowledgeDocument.objects.filter(
        pk=document_id,
        processing_token=claim_token,
    ).update(
        status=KnowledgeDocument.Status.FAILED,
        processing_token=None,
        processing_started_at=None,
        error_message=safe_message[:1000],
        updated_at=timezone.now(),
    )


def process_knowledge_document(document, provider=None):
    """
    Synchronously extract, chunk, embed, and persist vectors for a KnowledgeDocument.

    Uses an atomic claim token so concurrent requests cannot race, runs external
    embedding calls outside the final transaction, and swaps chunks atomically.
    """
    claim_token = _claim_document_for_processing(document)
    doc_id = document.pk

    try:
        active_provider = provider or get_embedding_provider()
        dimensions = active_provider.get_dimensions()
        model_name = active_provider.get_model_name()

        if dimensions != DEFAULT_VECTOR_DIMENSIONS:
            raise EmbeddingProviderError(
                f'Embedding model "{model_name}" uses {dimensions} dimensions, '
                f'which is incompatible with the configured {DEFAULT_VECTOR_DIMENSIONS}-dimensional vector store.',
                status_code=500,
            )

        extracted_text, was_truncated = extract_text_from_knowledge_document(document)
        chunks = chunk_text(extracted_text)
        if not chunks:
            raise KnowledgeExtractionError(
                'No non-empty text chunks could be generated from this document.'
            )

        chunk_texts = [chunk.content for chunk in chunks]
        vectors = active_provider.embed_texts(chunk_texts)
        if len(vectors) != len(chunks):
            raise EmbeddingProviderError(
                f'Embedding count mismatch: expected {len(chunks)}, received {len(vectors)}.'
            )

        validated_vectors = [
            validate_embedding_vector(vec, dimensions) for vec in vectors
        ]

        with transaction.atomic():
            locked_doc = (
                KnowledgeDocument.objects.select_for_update()
                .filter(pk=doc_id, processing_token=claim_token)
                .first()
            )
            if locked_doc is None:
                if not KnowledgeDocument.objects.filter(pk=doc_id).exists():
                    raise KnowledgeProcessingError(
                        'Knowledge document was deleted while processing.',
                        status_code=404,
                    )
                raise KnowledgeProcessingError(
                    'Processing ownership was superseded by another request.',
                    status_code=409,
                )

            KnowledgeChunk.objects.filter(document=locked_doc).delete()

            chunk_objects = [
                KnowledgeChunk(
                    document=locked_doc,
                    chunk_index=chunk.chunk_index,
                    content=chunk.content,
                    content_hash=chunk.content_hash,
                    token_count=chunk.token_count,
                    embedding_model=model_name,
                    embedding_dimensions=dimensions,
                    embedding=vector,
                )
                for chunk, vector in zip(chunks, validated_vectors, strict=True)
            ]
            KnowledgeChunk.objects.bulk_create(chunk_objects)

            locked_doc.total_chunks = len(chunk_objects)
            locked_doc.embedding_model = model_name
            locked_doc.embedding_dimensions = dimensions
            locked_doc.text_truncated = was_truncated
            locked_doc.status = KnowledgeDocument.Status.COMPLETED
            locked_doc.processing_token = None
            locked_doc.processing_started_at = None
            locked_doc.error_message = ''
            locked_doc.save(
                update_fields=[
                    'total_chunks',
                    'embedding_model',
                    'embedding_dimensions',
                    'text_truncated',
                    'status',
                    'processing_token',
                    'processing_started_at',
                    'error_message',
                    'updated_at',
                ]
            )

        refreshed = KnowledgeDocument.objects.filter(pk=doc_id).first()
        if refreshed is None:
            raise KnowledgeProcessingError(
                'Knowledge document was deleted while processing.',
                status_code=404,
            )
        return refreshed

    except KnowledgeProcessingError:
        raise
    except KnowledgeExtractionError as exc:
        safe_msg = str(exc)
        _mark_document_failed(doc_id, claim_token, safe_msg)
        doc_obj = KnowledgeDocument.objects.filter(pk=doc_id).first()
        raise KnowledgeProcessingError(safe_msg, document=doc_obj, status_code=422) from exc
    except EmbeddingProviderError as exc:
        safe_msg = str(exc)
        _mark_document_failed(doc_id, claim_token, safe_msg)
        doc_obj = KnowledgeDocument.objects.filter(pk=doc_id).first()
        raise KnowledgeProcessingError(
            safe_msg, document=doc_obj, status_code=exc.status_code
        ) from exc
    except Exception:
        logger.exception(
            'Unexpected error while processing KnowledgeDocument id=%s',
            doc_id,
        )
        safe_msg = 'Document processing failed due to an unexpected internal error.'
        _mark_document_failed(doc_id, claim_token, safe_msg)
        doc_obj = KnowledgeDocument.objects.filter(pk=doc_id).first()
        raise KnowledgeProcessingError(safe_msg, document=doc_obj, status_code=500) from None


def delete_knowledge_document(document):
    """
    Delete a KnowledgeDocument, cascade-delete its chunks, and clean up stored file after commit.
    """
    file_name = document.file.name if document.file else ''
    storage = document.file.storage if document.file else None

    with transaction.atomic():
        document.delete()
        if file_name and storage:
            transaction.on_commit(lambda: safe_delete_storage_file(storage, file_name))


def safe_delete_storage_file(storage, file_name):
    """Best-effort deletion of a stored knowledge document file without raising on I/O errors."""
    if not storage or not file_name:
        return
    try:
        if storage.exists(file_name):
            storage.delete(file_name)
    except OSError:
        logger.warning('Failed to delete knowledge file from storage.')
