from collections.abc import Mapping

from rest_framework import serializers

from jobs.models import Job
from resumes.models import Resume

from .models import ResumeAnalysis


class ResumeAnalysisListSerializer(serializers.ModelSerializer):
    """Lightweight summary serializer for analysis history listings."""

    class Meta:
        model = ResumeAnalysis
        fields = (
            'id',
            'status',
            'match_score',
            'resume_snapshot',
            'job_snapshot',
            'provider_name',
            'error_message',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields


class ResumeAnalysisDetailSerializer(serializers.ModelSerializer):
    """Full analysis dashboard payload including breakdown, comparison, and AI feedback."""

    can_retry = serializers.SerializerMethodField()

    class Meta:
        model = ResumeAnalysis
        fields = (
            'id',
            'status',
            'match_score',
            'score_breakdown',
            'comparison_result',
            'ai_feedback',
            'resume_snapshot',
            'job_snapshot',
            'provider_name',
            'error_message',
            'can_retry',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields

    def get_can_retry(self, obj):
        return (
            obj.status == ResumeAnalysis.Status.FAILED
            and obj.resume_id is not None
            and obj.job_id is not None
        )


class ResumeAnalysisStatusSerializer(serializers.ModelSerializer):
    """Status payload for GET /api/analyses/<id>/status/."""

    class Meta:
        model = ResumeAnalysis
        fields = ('id', 'status', 'match_score', 'error_message', 'updated_at')
        read_only_fields = fields


class ResumeAnalysisCreateSerializer(serializers.Serializer):
    """Validates resume_id and job_id ownership for starting an analysis."""

    ALLOWED_FIELDS = frozenset({'resume_id', 'job_id'})

    resume_id = serializers.UUIDField(required=True)
    job_id = serializers.UUIDField(required=True)

    def validate(self, attrs):
        if isinstance(self.initial_data, Mapping):
            unexpected = set(self.initial_data.keys()) - self.ALLOWED_FIELDS
            if unexpected:
                raise serializers.ValidationError(
                    {
                        field: 'This field is not allowed.'
                        for field in sorted(unexpected)
                    }
                )

        user = self.context['request'].user
        resume = Resume.objects.filter(id=attrs['resume_id'], user=user).first()
        if resume is None:
            raise serializers.ValidationError(
                {'resume_id': 'Selected resume was not found.'}
            )

        job = Job.objects.filter(id=attrs['job_id'], user=user).first()
        if job is None:
            raise serializers.ValidationError(
                {'job_id': 'Selected job was not found.'}
            )

        attrs['resume'] = resume
        attrs['job'] = job
        return attrs


class ResumeAnalysisQuerySerializer(serializers.Serializer):
    """Validates filter query parameters for GET /api/analyses/."""

    status = serializers.ChoiceField(
        choices=ResumeAnalysis.Status.choices,
        required=False,
        allow_blank=True,
    )
