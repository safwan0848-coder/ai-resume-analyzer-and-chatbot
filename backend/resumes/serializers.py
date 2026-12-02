from collections.abc import Mapping

from django.urls import reverse
from rest_framework import serializers

from .models import Resume
from .services import create_resume
from .validators import validate_resume_file


class ResumeSerializer(serializers.ModelSerializer):
    """Serializes resume metadata and its authenticated download endpoint."""

    download_url = serializers.SerializerMethodField()

    class Meta:
        model = Resume
        fields = (
            'id',
            'title',
            'original_filename',
            'file_type',
            'file_size',
            'created_at',
            'updated_at',
            'download_url',
        )
        read_only_fields = fields

    def get_download_url(self, obj):
        return reverse('resumes:resume-download', kwargs={'resume_id': obj.id})


class ResumeUploadSerializer(serializers.Serializer):
    """Validates and creates a new resume upload for the authenticated user."""

    title = serializers.CharField(required=True, allow_blank=False, max_length=255)
    file = serializers.FileField(required=True)

    def validate_title(self, value):
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError('Title cannot be blank.')
        return trimmed

    def validate_file(self, value):
        self._file_metadata = validate_resume_file(value)
        return value

    def create(self, validated_data):
        request = self.context['request']
        return create_resume(
            user=request.user,
            title=validated_data['title'],
            uploaded_file=validated_data['file'],
            metadata=self._file_metadata,
        )


class ResumeUpdateSerializer(serializers.ModelSerializer):
    """Validates metadata-only updates (title) and rejects unexpected fields."""

    ALLOWED_UPDATE_FIELDS = frozenset({'title'})

    title = serializers.CharField(required=True, allow_blank=False, max_length=255)

    class Meta:
        model = Resume
        fields = ('title',)

    def validate_title(self, value):
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError('Title cannot be blank.')
        return trimmed

    def validate(self, attrs):
        if isinstance(self.initial_data, Mapping):
            unexpected_fields = set(self.initial_data.keys()) - self.ALLOWED_UPDATE_FIELDS
            if unexpected_fields:
                raise serializers.ValidationError(
                    {
                        field: 'This field cannot be updated or is not allowed.'
                        for field in sorted(unexpected_fields)
                    }
                )
        return attrs


class ResumeFileReplaceSerializer(serializers.Serializer):
    """Validates replacement resume file uploads."""

    file = serializers.FileField(required=True)

    def validate_file(self, value):
        self.file_metadata = validate_resume_file(value)
        return value
