import hashlib
import re
from dataclasses import dataclass

from django.conf import settings

DEFAULT_CHUNK_SIZE = 300
DEFAULT_CHUNK_OVERLAP = 50
_TOKEN_PATTERN = re.compile(r'\w+|[^\w\s]')


@dataclass(frozen=True)
class TextChunk:
    """Immutable representation of a single document chunk prior to embedding."""

    chunk_index: int
    content: str
    content_hash: str
    token_count: int


def estimate_token_count(text):
    """
    Estimate token count using a word-and-punctuation regex tokenizer.

    This lightweight offline estimator avoids external tokenizer downloads and
    tracks word/punctuation boundaries consistently across chunking and storage.
    """
    if not text or not text.strip():
        return 0
    return max(1, len(_TOKEN_PATTERN.findall(text)))


def _split_long_paragraph_by_words(paragraph, chunk_size, overlap):
    words = paragraph.split()
    if not words:
        return []

    segments = []
    start = 0
    while start < len(words):
        current_words = []
        idx = start
        while idx < len(words):
            candidate_words = current_words + [words[idx]]
            candidate_text = ' '.join(candidate_words)
            if current_words and estimate_token_count(candidate_text) > chunk_size:
                break
            current_words = candidate_words
            idx += 1

        segments.append(' '.join(current_words))
        if idx >= len(words):
            break

        if overlap <= 0:
            start = idx
        else:
            overlap_words = []
            back_idx = idx - 1
            while back_idx >= start:
                test_overlap = [words[back_idx]] + overlap_words
                if estimate_token_count(' '.join(test_overlap)) > overlap:
                    break
                overlap_words = test_overlap
                back_idx -= 1
            next_start = idx - len(overlap_words)
            start = max(start + 1, next_start)

    return segments


def _trailing_overlap_words(text, overlap):
    if overlap <= 0 or not text:
        return []
    words = text.split()
    selected = []
    for word in reversed(words):
        candidate = [word] + selected
        if estimate_token_count(' '.join(candidate)) > overlap:
            break
        selected = candidate
    return selected


def chunk_text(text, chunk_size=None, chunk_overlap=None):
    """
    Split normalized text into ordered, overlapping chunks preserving paragraph boundaries.

    Args:
        text: Normalized document text.
        chunk_size: Maximum estimated tokens per chunk.
        chunk_overlap: Target overlap tokens carried from the previous chunk.

    Returns:
        List of TextChunk instances with sequential chunk_index and SHA-256 content_hash.
    """
    resolved_size = (
        chunk_size
        if chunk_size is not None
        else getattr(settings, 'KNOWLEDGE_CHUNK_SIZE', DEFAULT_CHUNK_SIZE)
    )
    resolved_overlap = (
        chunk_overlap
        if chunk_overlap is not None
        else getattr(settings, 'KNOWLEDGE_CHUNK_OVERLAP', DEFAULT_CHUNK_OVERLAP)
    )

    if resolved_size <= 0:
        raise ValueError('chunk_size must be a positive integer.')
    if resolved_overlap < 0 or resolved_overlap >= resolved_size:
        raise ValueError('chunk_overlap must be >= 0 and strictly less than chunk_size.')

    if not text or not text.strip():
        return []

    raw_paragraphs = [p.strip() for p in re.split(r'\n{2,}', text) if p.strip()]
    units = []
    for paragraph in raw_paragraphs:
        if estimate_token_count(paragraph) <= resolved_size:
            units.append(paragraph)
        else:
            units.extend(
                _split_long_paragraph_by_words(paragraph, resolved_size, resolved_overlap)
            )

    raw_chunks = []
    current_parts = []

    for unit in units:
        if not current_parts:
            current_parts = [unit]
            continue

        candidate = '\n\n'.join(current_parts + [unit])
        if estimate_token_count(candidate) <= resolved_size:
            current_parts.append(unit)
        else:
            completed_chunk = '\n\n'.join(current_parts).strip()
            if completed_chunk:
                raw_chunks.append(completed_chunk)

            overlap_words = _trailing_overlap_words(completed_chunk, resolved_overlap)
            while overlap_words:
                overlap_prefix = ' '.join(overlap_words)
                with_overlap = f'{overlap_prefix}\n\n{unit}'
                if estimate_token_count(with_overlap) <= resolved_size:
                    current_parts = [overlap_prefix, unit]
                    break
                overlap_words = overlap_words[1:]
            else:
                current_parts = [unit]

    if current_parts:
        final_chunk = '\n\n'.join(current_parts).strip()
        if final_chunk:
            raw_chunks.append(final_chunk)

    results = []
    for index, content in enumerate(raw_chunks):
        content_hash = hashlib.sha256(content.encode('utf-8')).hexdigest()
        token_count = estimate_token_count(content)
        results.append(
            TextChunk(
                chunk_index=index,
                content=content,
                content_hash=content_hash,
                token_count=token_count,
            )
        )
    return results
