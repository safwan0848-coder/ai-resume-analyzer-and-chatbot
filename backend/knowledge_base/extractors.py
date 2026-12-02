import hashlib
import re
import unicodedata
import zipfile
from pathlib import PurePosixPath, PureWindowsPath

from django.conf import settings
from docx import Document
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from rest_framework import serializers

DEFAULT_MAX_KNOWLEDGE_FILE_SIZE = 10 * 1024 * 1024  # 10 MB
MIN_EXTRACTABLE_CHARS = 30
MAX_EXTRACTED_CHARS = 500_000
MAX_PDF_PAGES = 200
MAX_DOCX_ZIP_ENTRIES = 2000
MAX_DOCX_UNCOMPRESSED_SIZE = 50 * 1024 * 1024  # 50 MB
MAX_DOCX_COMPRESSION_RATIO = 100

ALLOWED_EXTENSIONS = {
    '.pdf': 'PDF',
    '.docx': 'DOCX',
    '.txt': 'TXT',
}

ALLOWED_CONTENT_TYPES = {
    'PDF': frozenset({'application/pdf'}),
    'DOCX': frozenset(
        {
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/octet-stream',
        }
    ),
    'TXT': frozenset({'text/plain', 'text/markdown', 'application/octet-stream'}),
}


class KnowledgeExtractionError(Exception):
    """Raised when a knowledge document cannot be safely read or extracted."""


def _format_max_size(max_size):
    if max_size >= 1024 * 1024:
        if max_size % (1024 * 1024) == 0:
            return f'{max_size // (1024 * 1024)} MB'
        return f'{max_size / (1024 * 1024):.1f} MB'
    if max_size >= 1024:
        return f'{max(1, max_size // 1024)} KB'
    return f'{max_size} bytes'


def sanitize_original_filename(filename):
    """Strip both Windows and POSIX directory components and bound length."""
    raw = (filename or '').strip()
    if not raw:
        return 'document'
    win_name = PureWindowsPath(raw).name
    posix_name = PurePosixPath(win_name).name.strip()
    if not posix_name or posix_name in ('.', '..'):
        return 'document'
    return posix_name[:255]


def compute_sha256(file_obj):
    """Compute SHA-256 hex digest in streaming 64 KB chunks and reset cursor."""
    hasher = hashlib.sha256()
    file_obj.seek(0)
    try:
        while True:
            chunk = file_obj.read(65536)
            if not chunk:
                break
            hasher.update(chunk)
    finally:
        file_obj.seek(0)
    return hasher.hexdigest()


def _validate_pdf_signature(file_obj):
    header = file_obj.read(5)
    if header != b'%PDF-':
        raise serializers.ValidationError(
            'Invalid PDF file. The file content does not match the PDF format.'
        )


def _check_docx_zip_limits(archive, error_cls=serializers.ValidationError):
    infos = archive.infolist()
    if len(infos) > MAX_DOCX_ZIP_ENTRIES:
        raise error_cls(
            f'DOCX archive contains too many entries (limit {MAX_DOCX_ZIP_ENTRIES}).'
        )

    total_uncompressed = 0
    total_compressed = 0
    for info in infos:
        total_uncompressed += max(0, info.file_size)
        total_compressed += max(0, info.compress_size)
        if total_uncompressed > MAX_DOCX_UNCOMPRESSED_SIZE:
            raise error_cls(
                'DOCX uncompressed content exceeds the maximum safe processing limit.'
            )

    if total_uncompressed > 5 * 1024 * 1024:
        ratio = total_uncompressed / max(1, total_compressed)
        if ratio > MAX_DOCX_COMPRESSION_RATIO:
            raise error_cls(
                'DOCX archive compression ratio exceeds safe limits.'
            )

    return {info.filename for info in infos}


def _validate_docx_signature(file_obj):
    header = file_obj.read(4)
    if header != b'PK\x03\x04':
        raise serializers.ValidationError(
            'Invalid DOCX file. The file content does not match the DOCX format.'
        )
    file_obj.seek(0)
    try:
        with zipfile.ZipFile(file_obj) as archive:
            names = _check_docx_zip_limits(archive, error_cls=serializers.ValidationError)
    except zipfile.BadZipFile as exc:
        raise serializers.ValidationError(
            'Invalid or corrupted DOCX file.'
        ) from exc

    has_content_types = '[Content_Types].xml' in names
    has_word_dir = any(name.startswith('word/') for name in names)
    if not (has_content_types and has_word_dir):
        raise serializers.ValidationError(
            'Invalid DOCX structure. Only valid Microsoft Word (.docx) files are allowed.'
        )


def _validate_txt_content(file_obj):
    sample = file_obj.read(65536)
    if b'\x00' in sample or sample.startswith((b'%PDF-', b'PK\x03\x04')):
        raise serializers.ValidationError(
            'Invalid TXT file. Binary content is not allowed in plain text documents.'
        )
    try:
        sample.decode('utf-8')
    except UnicodeDecodeError:
        try:
            sample.decode('cp1252')
        except UnicodeDecodeError as exc:
            raise serializers.ValidationError(
                'Invalid TXT file. Text must be UTF-8 or Latin-1 compatible.'
            ) from exc


def validate_knowledge_file(file_obj):
    """Validate uploaded knowledge document extension, size, MIME type, and content signature."""
    if not file_obj:
        raise serializers.ValidationError('A document file is required.')

    safe_filename = sanitize_original_filename(getattr(file_obj, 'name', ''))
    ext = PurePosixPath(safe_filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise serializers.ValidationError(
            'Unsupported file extension. Only PDF (.pdf), DOCX (.docx), and TXT (.txt) files are allowed.'
        )

    file_type = ALLOWED_EXTENSIONS[ext]
    file_size = getattr(file_obj, 'size', None)
    if file_size is None or file_size <= 0:
        raise serializers.ValidationError('Uploaded file is empty.')

    max_size = getattr(settings, 'KNOWLEDGE_MAX_FILE_SIZE', DEFAULT_MAX_KNOWLEDGE_FILE_SIZE)
    if file_size > max_size:
        raise serializers.ValidationError(
            f'File size exceeds the maximum allowed limit of {_format_max_size(max_size)}.'
        )

    content_type = (getattr(file_obj, 'content_type', '') or '').split(';')[0].strip().lower()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES[file_type]:
        raise serializers.ValidationError(
            f'Invalid content type "{content_type}" for a {file_type} file.'
        )

    try:
        file_obj.seek(0)
        if file_type == 'PDF':
            _validate_pdf_signature(file_obj)
        elif file_type == 'DOCX':
            _validate_docx_signature(file_obj)
        else:
            _validate_txt_content(file_obj)
    finally:
        file_obj.seek(0)

    return {
        'original_filename': safe_filename,
        'file_type': file_type,
        'file_size': file_size,
    }


def normalize_knowledge_text(raw_text, max_chars=MAX_EXTRACTED_CHARS):
    """
    Normalize Unicode, strip control chars, preserve paragraphs, and bound size.

    Returns:
        Tuple of (normalized_text, was_truncated).
    """
    if not raw_text:
        return '', False

    normalized = unicodedata.normalize('NFKC', raw_text)
    normalized = normalized.replace('\r\n', '\n').replace('\r', '\n')
    normalized = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', ' ', normalized)

    paragraphs = []
    current_lines = []
    for raw_line in normalized.split('\n'):
        clean_line = re.sub(r'[ \t]+', ' ', raw_line).strip()
        if clean_line:
            current_lines.append(clean_line)
        elif current_lines:
            paragraphs.append(' '.join(current_lines))
            current_lines = []

    if current_lines:
        paragraphs.append(' '.join(current_lines))

    cleaned = '\n\n'.join(paragraphs)
    was_truncated = False
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars].rstrip()
        was_truncated = True
    return cleaned, was_truncated


def _extract_pdf_text(file_obj):
    try:
        reader = PdfReader(file_obj)
    except (PdfReadError, Exception) as exc:
        raise KnowledgeExtractionError(
            'Unable to read the PDF file. It may be corrupted or malformed.'
        ) from exc

    if getattr(reader, 'is_encrypted', False):
        raise KnowledgeExtractionError(
            'Encrypted or password-protected PDF files are not supported.'
        )

    try:
        page_count = len(reader.pages)
    except Exception as exc:
        raise KnowledgeExtractionError(
            'Unable to read pages from the PDF file.'
        ) from exc

    if page_count > MAX_PDF_PAGES:
        raise KnowledgeExtractionError(
            f'PDF page count ({page_count}) exceeds the maximum allowed limit of {MAX_PDF_PAGES} pages.'
        )

    pages_text = []
    accumulated_chars = 0
    truncated_early = False
    try:
        for page in reader.pages:
            text = page.extract_text() or ''
            if text.strip():
                pages_text.append(text)
                accumulated_chars += len(text)
                if accumulated_chars > MAX_EXTRACTED_CHARS + 5000:
                    truncated_early = True
                    break
    except Exception as exc:
        raise KnowledgeExtractionError(
            'Failed to extract text from one or more PDF pages.'
        ) from exc

    cleaned, was_truncated = normalize_knowledge_text('\n\n'.join(pages_text))
    alnum_count = sum(1 for ch in cleaned if ch.isalnum())
    if alnum_count < MIN_EXTRACTABLE_CHARS:
        raise KnowledgeExtractionError(
            'No selectable text found in this PDF. Scanned or image-only PDFs '
            'require OCR, which is not supported in this phase.'
        )
    return cleaned, (was_truncated or truncated_early)


def _extract_docx_text(file_obj):
    try:
        file_obj.seek(0)
        with zipfile.ZipFile(file_obj) as archive:
            _check_docx_zip_limits(archive, error_cls=KnowledgeExtractionError)
        file_obj.seek(0)
        document = Document(file_obj)
    except KnowledgeExtractionError:
        raise
    except Exception as exc:
        raise KnowledgeExtractionError(
            'Unable to read the DOCX file. It may be corrupted or malformed.'
        ) from exc

    parts = []
    for paragraph in document.paragraphs:
        if paragraph.text and paragraph.text.strip():
            parts.append(paragraph.text)

    for table in document.tables:
        for row in table.rows:
            row_cells = [
                cell.text.strip()
                for cell in row.cells
                if cell.text and cell.text.strip()
            ]
            if row_cells:
                parts.append(' | '.join(row_cells))

    cleaned, was_truncated = normalize_knowledge_text('\n\n'.join(parts))
    alnum_count = sum(1 for ch in cleaned if ch.isalnum())
    if alnum_count < MIN_EXTRACTABLE_CHARS:
        raise KnowledgeExtractionError(
            'The DOCX file does not contain enough selectable text to ingest.'
        )
    return cleaned, was_truncated


def _extract_txt_text(file_obj):
    raw_bytes = file_obj.read(MAX_EXTRACTED_CHARS * 4 + 1)
    if not raw_bytes:
        raise KnowledgeExtractionError('The TXT file is empty.')
    if b'\x00' in raw_bytes:
        raise KnowledgeExtractionError('The TXT file contains invalid binary data.')

    truncated_read = len(raw_bytes) > MAX_EXTRACTED_CHARS * 4
    if truncated_read:
        raw_bytes = raw_bytes[: MAX_EXTRACTED_CHARS * 4]

    decoded = None
    for encoding in ('utf-8-sig', 'utf-8', 'cp1252'):
        try:
            decoded = raw_bytes.decode(encoding, errors='ignore' if truncated_read else 'strict')
            break
        except UnicodeDecodeError:
            continue

    if decoded is None:
        raise KnowledgeExtractionError(
            'Unable to decode the TXT file as UTF-8 or Latin-1 text.'
        )

    cleaned, was_truncated = normalize_knowledge_text(decoded)
    alnum_count = sum(1 for ch in cleaned if ch.isalnum())
    if alnum_count < MIN_EXTRACTABLE_CHARS:
        raise KnowledgeExtractionError(
            'The TXT file does not contain enough text to ingest.'
        )
    return cleaned, (was_truncated or truncated_read)


def extract_text_from_knowledge_document(document):
    """Extract normalized text from a KnowledgeDocument's stored PDF, DOCX, or TXT file."""
    try:
        file_handle = document.file.open('rb')
    except (FileNotFoundError, OSError) as exc:
        raise KnowledgeExtractionError(
            'Knowledge document file could not be found in storage.'
        ) from exc

    try:
        if document.file_type == 'PDF':
            return _extract_pdf_text(file_handle)
        if document.file_type == 'DOCX':
            return _extract_docx_text(file_handle)
        if document.file_type == 'TXT':
            return _extract_txt_text(file_handle)
        raise KnowledgeExtractionError(
            f'Unsupported document file type "{document.file_type}".'
        )
    finally:
        file_handle.close()
