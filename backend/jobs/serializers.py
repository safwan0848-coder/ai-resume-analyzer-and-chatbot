from collections.abc import Mapping

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import URLValidator
from rest_framework import serializers

from .models import Job

DESCRIPTION_MIN_LENGTH = 30
DESCRIPTION_MAX_LENGTH = 30000
DESCRIPTION_PREVIEW_LENGTH = 160
MAX_SKILLS_COUNT = 50
MAX_SKILL_LENGTH = 60

_HTTP_URL_VALIDATOR = URLValidator(schemes=['http', 'https'])


class JobListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for paginated job listings with description_preview."""

    description_preview = serializers.SerializerMethodField()

    class Meta:
        model = Job
        fields = (
            'id',
            'title',
            'company_name',
            'description_preview',
            'location',
            'employment_type',
            'work_mode',
            'experience_level',
            'salary_range',
            'skills',
            'source_url',
            'status',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields

    def get_description_preview(self, obj):
        normalized = ' '.join((obj.description or '').split())
        if len(normalized) <= DESCRIPTION_PREVIEW_LENGTH:
            return normalized
        return f'{normalized[:DESCRIPTION_PREVIEW_LENGTH - 3].rstrip()}...'


class JobDetailSerializer(serializers.ModelSerializer):
    """Complete job representation including the full job description."""

    class Meta:
        model = Job
        fields = (
            'id',
            'title',
            'company_name',
            'description',
            'location',
            'employment_type',
            'work_mode',
            'experience_level',
            'salary_range',
            'skills',
            'source_url',
            'status',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields


class JobWriteSerializer(serializers.ModelSerializer):
    """Validates job creation and partial updates, rejecting unexpected fields."""

    ALLOWED_FIELDS = frozenset(
        {
            'title',
            'company_name',
            'description',
            'location',
            'employment_type',
            'work_mode',
            'experience_level',
            'salary_range',
            'skills',
            'source_url',
            'status',
        }
    )

    title = serializers.CharField(required=True, allow_blank=False, max_length=255)
    company_name = serializers.CharField(required=True, allow_blank=False, max_length=255)
    description = serializers.CharField(required=True, allow_blank=False)
    location = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=255,
        default='',
    )
    experience_level = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=100,
        default='',
    )
    salary_range = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=120,
        default='',
    )
    source_url = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=500,
        default='',
    )
    skills = serializers.JSONField(required=False, default=list)

    class Meta:
        model = Job
        fields = (
            'title',
            'company_name',
            'description',
            'location',
            'employment_type',
            'work_mode',
            'experience_level',
            'salary_range',
            'skills',
            'source_url',
            'status',
        )

    def _require_non_blank(self, value, label):
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError(f'{label} cannot be blank.')
        return trimmed

    def validate_title(self, value):
        return self._require_non_blank(value, 'Job title')

    def validate_company_name(self, value):
        return self._require_non_blank(value, 'Company name')

    def validate_description(self, value):
        trimmed = value.strip()
        if len(trimmed) < DESCRIPTION_MIN_LENGTH:
            raise serializers.ValidationError(
                f'Job description must be at least {DESCRIPTION_MIN_LENGTH} characters long.'
            )
        if len(trimmed) > DESCRIPTION_MAX_LENGTH:
            raise serializers.ValidationError(
                f'Job description cannot exceed {DESCRIPTION_MAX_LENGTH} characters.'
            )
        return trimmed

    def validate_location(self, value):
        return value.strip()

    def validate_experience_level(self, value):
        return value.strip()

    def validate_salary_range(self, value):
        return value.strip()

    def validate_source_url(self, value):
        trimmed = value.strip()
        if not trimmed:
            return ''
        try:
            _HTTP_URL_VALIDATOR(trimmed)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(
                'Enter a valid HTTP or HTTPS URL.'
            ) from exc
        return trimmed

    def validate_skills(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError('Skills must be provided as a list.')
        if len(value) > MAX_SKILLS_COUNT:
            raise serializers.ValidationError(
                f'You can specify at most {MAX_SKILLS_COUNT} skills.'
            )

        cleaned = []
        seen = set()
        for item in value:
            if not isinstance(item, str):
                raise serializers.ValidationError('Each skill must be a text string.')
            trimmed = item.strip()
            if not trimmed:
                continue
            if len(trimmed) > MAX_SKILL_LENGTH:
                raise serializers.ValidationError(
                    f'Each skill must be {MAX_SKILL_LENGTH} characters or fewer.'
                )
            key = trimmed.lower()
            if key not in seen:
                seen.add(key)
                cleaned.append(trimmed)
        return cleaned

    def validate(self, attrs):
        if isinstance(self.initial_data, Mapping):
            unexpected_fields = set(self.initial_data.keys()) - self.ALLOWED_FIELDS
            if unexpected_fields:
                raise serializers.ValidationError(
                    {
                        field: 'This field cannot be set or is not allowed.'
                        for field in sorted(unexpected_fields)
                    }
                )
        return attrs


class JobQuerySerializer(serializers.Serializer):
    """Validates search and filter query parameters for GET /api/jobs/."""

    search = serializers.CharField(required=False, allow_blank=True, max_length=200)
    status = serializers.ChoiceField(
        choices=Job.ApplicationStatus.choices,
        required=False,
        allow_blank=True,
    )
    work_mode = serializers.ChoiceField(
        choices=Job.WorkMode.choices,
        required=False,
        allow_blank=True,
    )
    employment_type = serializers.ChoiceField(
        choices=Job.EmploymentType.choices,
        required=False,
        allow_blank=True,
    )

    def validate_search(self, value):
        return value.strip()
