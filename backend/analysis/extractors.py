import hashlib
import re
import unicodedata

from docx import Document
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from .models import ResumeExtraction

MIN_EXTRACTABLE_CHARS = 30
MAX_EXTRACTED_CHARS = 50000


class ExtractionError(Exception):
    """Raised when resume text cannot be reliably extracted."""


def compute_sha256(file_obj):
    """Compute SHA-256 hex digest of a file-like object and reset cursor."""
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


def normalize_extracted_text(raw_text):
    """Normalize Unicode, strip control characters, and collapse excess whitespace."""
    if not raw_text:
        return ''
    normalized = unicodedata.normalize('NFKC', raw_text)
    normalized = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', ' ', normalized)
    lines = [re.sub(r'[ \t]+', ' ', line).strip() for line in normalized.splitlines()]
    cleaned = '\n'.join(line for line in lines if line)
    if len(cleaned) > MAX_EXTRACTED_CHARS:
        cleaned = cleaned[:MAX_EXTRACTED_CHARS]
    return cleaned


def _extract_pdf_text(file_obj):
    try:
        reader = PdfReader(file_obj)
    except (PdfReadError, Exception) as exc:
        raise ExtractionError(
            'Unable to read the PDF file. It may be corrupted or malformed.'
        ) from exc

    if getattr(reader, 'is_encrypted', False):
        raise ExtractionError(
            'Encrypted or password-protected PDF files are not supported.'
        )

    pages_text = []
    try:
        for page in reader.pages:
            text = page.extract_text() or ''
            if text.strip():
                pages_text.append(text)
    except Exception as exc:
        raise ExtractionError(
            'Failed to extract text from one or more PDF pages.'
        ) from exc

    cleaned = normalize_extracted_text('\n'.join(pages_text))
    alnum_count = sum(1 for ch in cleaned if ch.isalnum())
    if alnum_count < MIN_EXTRACTABLE_CHARS:
        raise ExtractionError(
            'No selectable text found in this PDF. Scanned or image-only PDFs '
            'require OCR, which is not supported in this phase.'
        )
    return cleaned


def _extract_docx_text(file_obj):
    try:
        document = Document(file_obj)
    except Exception as exc:
        raise ExtractionError(
            'Unable to read the DOCX file. It may be corrupted or malformed.'
        ) from exc

    parts = []
    for paragraph in document.paragraphs:
        if paragraph.text and paragraph.text.strip():
            parts.append(paragraph.text)

    for table in document.tables:
        for row in table.rows:
            row_cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
            if row_cells:
                parts.append(' | '.join(row_cells))

    cleaned = normalize_extracted_text('\n'.join(parts))
    alnum_count = sum(1 for ch in cleaned if ch.isalnum())
    if alnum_count < MIN_EXTRACTABLE_CHARS:
        raise ExtractionError(
            'The DOCX file does not contain enough selectable text to analyze.'
        )
    return cleaned


def extract_text_from_resume(resume):
    """Extract normalized text from a Resume's stored PDF or DOCX file."""
    try:
        file_handle = resume.file.open('rb')
    except (FileNotFoundError, OSError) as exc:
        raise ExtractionError(
            'Resume file could not be found in storage.'
        ) from exc

    try:
        file_hash = compute_sha256(file_handle)
        if resume.file_type == 'PDF':
            text = _extract_pdf_text(file_handle)
        elif resume.file_type == 'DOCX':
            text = _extract_docx_text(file_handle)
        else:
            raise ExtractionError(f'Unsupported resume file type: {resume.file_type}.')
    finally:
        file_handle.close()

    return file_hash, text


def get_or_extract_resume_text(resume):
    """
    Return a completed ResumeExtraction for the current Resume file version,
    reusing cached text when the SHA-256 hash matches.
    """
    existing = ResumeExtraction.objects.filter(resume=resume).first()

    try:
        with resume.file.open('rb') as handle:
            current_hash = compute_sha256(handle)
    except (FileNotFoundError, OSError) as exc:
        raise ExtractionError('Resume file could not be found in storage.') from exc

    if (
        existing
        and existing.status == ResumeExtraction.Status.COMPLETED
        and existing.source_file_hash == current_hash
        and existing.extracted_text
    ):
        return existing

    try:
        file_hash, text = extract_text_from_resume(resume)
    except ExtractionError as exc:
        ResumeExtraction.objects.update_or_create(
            resume=resume,
            defaults={
                'source_file_hash': current_hash,
                'extracted_text': '',
                'char_count': 0,
                'status': ResumeExtraction.Status.FAILED,
                'error_message': str(exc),
            },
        )
        raise

    extraction, _ = ResumeExtraction.objects.update_or_create(
        resume=resume,
        defaults={
            'source_file_hash': file_hash,
            'extracted_text': text,
            'char_count': len(text),
            'status': ResumeExtraction.Status.COMPLETED,
            'error_message': '',
        },
    )
    return extraction
