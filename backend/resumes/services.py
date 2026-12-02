import logging

from django.db import transaction
from django.shortcuts import get_object_or_404

from .models import Resume, resume_upload_to

logger = logging.getLogger(__name__)


def safe_delete_stored_file(storage, file_name):
    """
    Delete a file from storage without raising if it is missing or if the
    storage backend errors, preventing storage failures from breaking DB state.
    """
    if not storage or not file_name:
        return
    try:
        if storage.exists(file_name):
            storage.delete(file_name)
    except Exception:
        logger.warning('Failed to delete stored resume file cleanly.', exc_info=True)


def create_resume(user, title, uploaded_file, metadata):
    """
    Save an uploaded resume file to storage once and persist the Resume record.
    Cleans up the newly stored file if the database INSERT fails.
    """
    resume = Resume(
        user=user,
        title=title,
        original_filename=metadata['original_filename'],
        file_type=metadata['file_type'],
        file_size=metadata['file_size'],
    )
    storage = resume.file.storage
    target_path = resume_upload_to(resume, metadata['original_filename'])
    saved_path = storage.save(target_path, uploaded_file)
    resume.file.name = saved_path

    try:
        with transaction.atomic():
            resume.save()
    except Exception:
        safe_delete_stored_file(storage, saved_path)
        raise

    return resume


def replace_resume_file(resume_id, user, new_file, metadata):
    """
    Replace an existing resume file inside a transaction using select_for_update().

    Note: PostgreSQL enforces row-level locking for SELECT ... FOR UPDATE under
    concurrent requests; SQLite uses database-level write locking and does not
    provide identical concurrent row-locking semantics.
    """
    with transaction.atomic():
        locked_resume = get_object_or_404(
            Resume.objects.select_for_update(),
            id=resume_id,
            user=user,
        )
        storage = locked_resume.file.storage
        old_file_name = locked_resume.file.name
        target_path = resume_upload_to(locked_resume, metadata['original_filename'])
        saved_path = storage.save(target_path, new_file)

        try:
            locked_resume.file.name = saved_path
            locked_resume.original_filename = metadata['original_filename']
            locked_resume.file_type = metadata['file_type']
            locked_resume.file_size = metadata['file_size']
            locked_resume.save(
                update_fields=[
                    'file',
                    'original_filename',
                    'file_type',
                    'file_size',
                    'updated_at',
                ]
            )
        except Exception:
            safe_delete_stored_file(storage, saved_path)
            raise

        if old_file_name and old_file_name != saved_path:
            transaction.on_commit(
                lambda: safe_delete_stored_file(storage, old_file_name)
            )

    return locked_resume
