import hashlib
import math
import time
from abc import ABC, abstractmethod

import httpx
from django.conf import settings

from .models import DEFAULT_VECTOR_DIMENSIONS


class EmbeddingProviderError(Exception):
    """Raised when an embedding provider fails, times out, or returns invalid vectors."""

    def __init__(self, message, status_code=502):
        super().__init__(message)
        self.status_code = status_code


class EmbeddingProvider(ABC):
    """Provider-independent interface for generating dense text embeddings."""

    @abstractmethod
    def embed_text(self, text):
        """Return a single embedding vector (list[float]) for the input text."""

    @abstractmethod
    def embed_texts(self, texts):
        """Return a list of embedding vectors matching the order of input texts."""

    @abstractmethod
    def get_model_name(self):
        """Return the canonical embedding model identifier."""

    @abstractmethod
    def get_dimensions(self):
        """Return the configured vector dimensionality."""


def validate_embedding_vector(vector, expected_dimensions):
    """Validate that an embedding vector is a finite float list of expected_dimensions."""
    if not isinstance(vector, list) or len(vector) != expected_dimensions:
        actual = len(vector) if isinstance(vector, list) else type(vector).__name__
        raise EmbeddingProviderError(
            f'Embedding dimension mismatch: expected {expected_dimensions}, got {actual}.'
        )
    validated = []
    for value in vector:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise EmbeddingProviderError('Embedding vector contains non-numeric values.')
        float_val = float(value)
        if not math.isfinite(float_val):
            raise EmbeddingProviderError('Embedding vector contains non-finite values.')
        validated.append(float_val)
    return validated


class MockEmbeddingProvider(EmbeddingProvider):
    """Deterministic local embedding provider for automated tests without external API calls."""

    def __init__(self, model_name='mock-embedding-v1', dimensions=DEFAULT_VECTOR_DIMENSIONS):
        if dimensions != DEFAULT_VECTOR_DIMENSIONS:
            raise EmbeddingProviderError(
                f'Unsupported embedding dimensions {dimensions}; database schema requires {DEFAULT_VECTOR_DIMENSIONS}.'
            )
        self.model_name = model_name
        self.dimensions = dimensions

    def get_model_name(self):
        return self.model_name

    def get_dimensions(self):
        return self.dimensions

    def embed_text(self, text):
        return self.embed_texts([text])[0]

    def embed_texts(self, texts):
        if not texts:
            return []
        vectors = []
        for text in texts:
            if not isinstance(text, str) or not text.strip():
                raise EmbeddingProviderError('Cannot embed empty text.')
            digest = hashlib.sha256(f'{self.model_name}:{text}'.encode('utf-8')).digest()
            raw = []
            counter = 0
            while len(raw) < self.dimensions:
                block = hashlib.sha256(digest + counter.to_bytes(4, 'big')).digest()
                for byte in block:
                    if len(raw) >= self.dimensions:
                        break
                    raw.append((byte / 127.5) - 1.0)
                counter += 1
            norm = math.sqrt(sum(v * v for v in raw)) or 1.0
            normalized = [round(v / norm, 6) for v in raw]
            vectors.append(validate_embedding_vector(normalized, self.dimensions))
        return vectors


class OpenAIEmbeddingProvider(EmbeddingProvider):
    """OpenAI-compatible REST embedding provider using httpx (default: text-embedding-3-small)."""

    def __init__(
        self,
        api_key,
        model_name='text-embedding-3-small',
        base_url='https://api.openai.com/v1',
        dimensions=DEFAULT_VECTOR_DIMENSIONS,
        timeout_seconds=30,
        batch_size=64,
        max_retries=2,
    ):
        if not api_key:
            raise EmbeddingProviderError(
                'EMBEDDING_API_KEY is not configured. Set it in backend/.env to generate embeddings.',
                status_code=503,
            )
        if dimensions != DEFAULT_VECTOR_DIMENSIONS:
            raise EmbeddingProviderError(
                f'Unsupported embedding dimensions {dimensions}; database schema requires {DEFAULT_VECTOR_DIMENSIONS}.'
            )
        if batch_size <= 0:
            raise ValueError('batch_size must be positive.')

        self.api_key = api_key
        self.model_name = model_name
        self.base_url = base_url.rstrip('/')
        self.dimensions = dimensions
        self.timeout_seconds = timeout_seconds
        self.batch_size = batch_size
        self.max_retries = max_retries

    def get_model_name(self):
        return self.model_name

    def get_dimensions(self):
        return self.dimensions

    def embed_text(self, text):
        return self.embed_texts([text])[0]

    def embed_texts(self, texts):
        if not texts:
            return []
        for text in texts:
            if not isinstance(text, str) or not text.strip():
                raise EmbeddingProviderError('Cannot generate embeddings for empty text.')

        all_vectors = []
        for start in range(0, len(texts), self.batch_size):
            batch = texts[start : start + self.batch_size]
            all_vectors.extend(self._embed_batch(batch))
        return all_vectors

    def _embed_batch(self, batch):
        url = f'{self.base_url}/embeddings'
        headers = {
            'Authorization': f'Bearer {self.api_key}',
            'Content-Type': 'application/json',
        }
        payload = {
            'model': self.model_name,
            'input': batch,
        }
        if self.model_name.startswith('text-embedding-3'):
            payload['dimensions'] = self.dimensions

        last_error = None
        for attempt in range(self.max_retries + 1):
            try:
                with httpx.Client(timeout=self.timeout_seconds) as client:
                    response = client.post(url, headers=headers, json=payload)
            except httpx.TimeoutException as exc:
                last_error = EmbeddingProviderError(
                    'Embedding provider request timed out.',
                    status_code=504,
                )
                if attempt < self.max_retries:
                    time.sleep(0.5 * (attempt + 1))
                    continue
                raise last_error from exc
            except httpx.HTTPError as exc:
                raise EmbeddingProviderError(
                    'Unable to reach the embedding provider service.',
                    status_code=502,
                ) from exc

            if response.status_code == 429:
                last_error = EmbeddingProviderError(
                    'Embedding provider rate limit exceeded. Please try again later.',
                    status_code=429,
                )
                if attempt < self.max_retries:
                    time.sleep(0.5 * (attempt + 1))
                    continue
                raise last_error

            if response.status_code >= 500:
                last_error = EmbeddingProviderError(
                    'Embedding provider service returned a server error.',
                    status_code=502,
                )
                if attempt < self.max_retries:
                    time.sleep(0.5 * (attempt + 1))
                    continue
                raise last_error

            if response.status_code >= 400:
                raise EmbeddingProviderError(
                    f'Embedding provider rejected the request (HTTP {response.status_code}).',
                    status_code=502,
                )

            try:
                body = response.json()
            except ValueError as exc:
                raise EmbeddingProviderError(
                    'Embedding provider returned invalid JSON.'
                ) from exc

            if not isinstance(body, dict) or not isinstance(body.get('data'), list):
                raise EmbeddingProviderError(
                    'Embedding provider returned an unexpected response structure.'
                )

            data_items = body['data']
            if len(data_items) != len(batch):
                raise EmbeddingProviderError(
                    f'Embedding count mismatch: sent {len(batch)} texts, received {len(data_items)} vectors.'
                )

            ordered_vectors = [None] * len(batch)
            seen_indices = set()
            for item in data_items:
                if not isinstance(item, dict) or 'embedding' not in item or 'index' not in item:
                    raise EmbeddingProviderError('Embedding item missing index or vector data.')
                idx = item['index']
                if isinstance(idx, bool) or not isinstance(idx, int):
                    raise EmbeddingProviderError('Embedding item index must be an integer.')
                if idx < 0 or idx >= len(batch):
                    raise EmbeddingProviderError(
                        f'Embedding item index {idx} is out of expected range 0..{len(batch) - 1}.'
                    )
                if idx in seen_indices:
                    raise EmbeddingProviderError(
                        f'Duplicate embedding item index {idx} returned by provider.'
                    )
                seen_indices.add(idx)
                ordered_vectors[idx] = validate_embedding_vector(
                    item['embedding'], self.dimensions
                )

            if len(seen_indices) != len(batch):
                raise EmbeddingProviderError('Embedding response is missing one or more indices.')
            return ordered_vectors

        raise last_error or EmbeddingProviderError('Embedding generation failed.')


def get_embedding_provider():
    """Instantiate the configured embedding provider from Django settings."""
    provider_name = getattr(settings, 'EMBEDDING_PROVIDER', 'openai').strip().lower()
    dimensions = int(getattr(settings, 'EMBEDDING_DIMENSIONS', DEFAULT_VECTOR_DIMENSIONS))
    model_name = getattr(settings, 'EMBEDDING_MODEL', 'text-embedding-3-small')

    if provider_name == 'mock':
        return MockEmbeddingProvider(
            model_name=model_name or 'mock-embedding-v1',
            dimensions=dimensions,
        )

    if provider_name == 'openai':
        return OpenAIEmbeddingProvider(
            api_key=getattr(settings, 'EMBEDDING_API_KEY', ''),
            model_name=model_name or 'text-embedding-3-small',
            base_url=getattr(settings, 'EMBEDDING_BASE_URL', 'https://api.openai.com/v1'),
            dimensions=dimensions,
            timeout_seconds=int(getattr(settings, 'EMBEDDING_TIMEOUT_SECONDS', 30)),
            batch_size=int(getattr(settings, 'EMBEDDING_BATCH_SIZE', 64)),
        )

    raise EmbeddingProviderError(
        f'Unsupported EMBEDDING_PROVIDER "{provider_name}".',
        status_code=500,
    )
