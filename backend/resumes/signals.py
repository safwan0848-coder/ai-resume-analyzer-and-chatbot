from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import Resume
from .services import safe_delete_stored_file


@receiver(post_delete, sender=Resume)
def cleanup_resume_file_on_delete(sender, instance, **kwargs):
    """
    Schedule physical file removal after the database transaction commits.
    Covers API deletes, Django Admin deletes, bulk queryset deletes, and
    User cascade deletions without leaving orphan files or breaking DB deletes.
    """
    if not instance.file:
        return

    storage = instance.file.storage
    file_name = instance.file.name
    if not file_name:
        return

    transaction.on_commit(lambda: safe_delete_stored_file(storage, file_name))
