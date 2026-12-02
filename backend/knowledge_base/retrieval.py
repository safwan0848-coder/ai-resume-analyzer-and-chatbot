from django.db import connection
from pgvector.django import CosineDistance

from .embeddings import (
    get_embedding_provider,
    validate_embedding_vector,
)
from .models import DEFAULT_VECTOR_DIMENSIONS, KnowledgeChunk, KnowledgeDocument

DEFAULT_TOP_K = 5
MAX_TOP_K = 20


class RetrievalError(Exception):
    """Base error for controlled retrieval failures."""

    def __init__(self, message, status_code=500):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class RetrievalConfigurationError(RetrievalError):
    """Raised when embedding model or vector dimension configuration is incompatible."""

    def __init__(self, message='Embedding configuration is incompatible with the vector store.'):
        super().__init__(message, status_code=500)


class UnsupportedVectorBackendError(RetrievalError):
    """Raised when vector similarity search is attempted on a non-PostgreSQL backend."""

    def __init__(self):
        super().__init__(
            'Semantic vector search requires PostgreSQL with the pgvector extension. '
            'The active SQLite backend does not support native vector similarity queries.',
            status_code=501,
        )


def retrieve_knowledge_chunks(
    query,
    top_k=DEFAULT_TOP_K,
    document_id=None,
    category=None,
    file_type=None,
    provider=None,
):
    """
    Embed a natural-language query and retrieve top-k matching shared knowledge chunks.

    Only chunks belonging to COMPLETED KnowledgeDocuments with matching
    embedding_model and embedding_dimensions are searched via PostgreSQL pgvector
    CosineDistance.
    """
    if connection.vendor != 'postgresql':
        raise UnsupportedVectorBackendError()

    if not isinstance(query, str):
        raise RetrievalError('Query must be a string.', status_code=400)

    cleaned_query = query.strip()
    if len(cleaned_query) < 2:

        
        raise RetrievalError('Query must be at least 2 characters long.', status_code=400)
    if (
        isinstance(top_k, bool)
        or not isinstance(top_k, int)
        or top_k < 1
        or top_k > MAX_TOP_K
    ):
        raise RetrievalError(
            f'top_k must be an integer between 1 and {MAX_TOP_K}.',
            status_code=400,
        )

    active_provider = provider or get_embedding_provider()
    model_name = active_provider.get_model_name()
    dimensions = active_provider.get_dimensions()

    if not isinstance(model_name, str) or not model_name.strip():
        raise RetrievalConfigurationError()
    if dimensions != DEFAULT_VECTOR_DIMENSIONS:
        raise RetrievalConfigurationError()

    raw_vector = active_provider.embed_text(cleaned_query)
    query_vector = validate_embedding_vector(raw_vector, dimensions)

    queryset = KnowledgeChunk.objects.select_related('document').filter(
        document__status=KnowledgeDocument.Status.COMPLETED,
        embedding_model=model_name,
        embedding_dimensions=dimensions,
    )

    if document_id is not None:
        queryset = queryset.filter(document_id=document_id)
    if category:
        queryset = queryset.filter(document__category=category)
    if file_type:
        queryset = queryset.filter(document__file_type=file_type)

    ranked_chunks = list(
        queryset.annotate(distance=CosineDistance('embedding', query_vector))
        .order_by('distance', 'chunk_index')[:top_k]
    )

    results = []
    for chunk in ranked_chunks:
        # Cosine similarity = 1 - cosine_distance (in [-1.0, 1.0], not a probability).
        similarity = round(1.0 - float(chunk.distance), 6)
        results.append(
            {
                'chunk_id': chunk.id,
                'document_id': chunk.document_id,
                'document_title': chunk.document.title,
                'document_category': chunk.document.category,
                'file_type': chunk.document.file_type,
                'chunk_index': chunk.chunk_index,
                'content': chunk.content,
                'token_count': chunk.token_count,
                'similarity': similarity,
            }
        )

    return {
        'query': cleaned_query,
        'results': results,
        'total_results': len(results),
    }
