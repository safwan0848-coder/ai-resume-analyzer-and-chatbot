from rest_framework.permissions import BasePermission


class IsKnowledgeAdmin(BasePermission):
    """Allow access only to authenticated active administrators (is_staff)."""

    message = 'Administrator privileges are required to manage the shared knowledge base.'

    def has_permission(self, request, view):
        user = getattr(request, 'user', None)
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and (user.is_staff or user.is_superuser)
        )
