import zipfile
from pathlib import Path

from django.conf import settings
from rest_framework import serializers

DEFAULT_MAX_RESUME_SIZE = 5 * 1024 * 1024  # 5 MB

ALLOWED_EXTENSIONS = {
    '.pdf': 'PDF',
    '.docx': 'DOCX',
}

ALLOWED_CONTENT_TYPES = {
    'PDF': frozenset({'application/pdf'}),
    'DOCX': frozenset(
        {
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/octet-stream',
        }
    ),
}


def _format_max_size(max_size):
    """Format byte limit into a readable MB, KB, or bytes label."""
    if max_size >= 1024 * 1024:
        if max_size % (1024 * 1024) == 0:
            return f'{max_size // (1024 * 1024)} MB'
        return f'{max_size / (1024 * 1024):.1f} MB'
    if max_size >= 1024:
        return f'{max(1, max_size // 1024)} KB'
    return f'{max_size} bytes'


def sanitize_original_filename(filename):
    """Strip directory components and bound length for safe metadata storage."""
    base_name = Path(filename or '').name.strip()
    if not base_name:
        return 'resume'
    return base_name[:255]


def _validate_pdf_signature(file_obj):
    header = file_obj.read(5)
    if header != b'%PDF-':
        raise serializers.ValidationError(
            'Invalid PDF file. The file content does not match the PDF format.'
        )


def _validate_docx_signature(file_obj):
    header = file_obj.read(4)
    if header != b'PK\x03\x04':
        raise serializers.ValidationError(
            'Invalid DOCX file. The file content does not match the DOCX format.'
        )
    file_obj.seek(0)
    try:
        with zipfile.ZipFile(file_obj) as archive:
            names = set(archive.namelist())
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


def validate_resume_file(file_obj):
    """Validate uploaded resume extension, size, MIME type, and binary signature."""
    if not file_obj:
        raise serializers.ValidationError('A resume file is required.')

    safe_filename = sanitize_original_filename(getattr(file_obj, 'name', ''))
    ext = Path(safe_filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise serializers.ValidationError(
            'Unsupported file extension. Only PDF (.pdf) and DOCX (.docx) files are allowed.'
        )

    file_type = ALLOWED_EXTENSIONS[ext]

    file_size = getattr(file_obj, 'size', None)
    if file_size is None or file_size <= 0:
        raise serializers.ValidationError('Uploaded file is empty.')

    max_size = getattr(settings, 'RESUME_MAX_FILE_SIZE', DEFAULT_MAX_RESUME_SIZE)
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
        else:
            _validate_docx_signature(file_obj)
    finally:
        file_obj.seek(0)

    return {
        'original_filename': safe_filename,
        'file_type': file_type,
        'file_size': file_size,
    }
