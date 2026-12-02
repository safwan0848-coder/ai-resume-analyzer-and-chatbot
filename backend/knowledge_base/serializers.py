from django.db import IntegrityError
from rest_framework import serializers

from .extractors import compute_sha256, validate_knowledge_file
from .models import KnowledgeChunk, KnowledgeDocument
from .retrieval import DEFAULT_TOP_K, MAX_TOP_K
from .services import safe_delete_storage_file

MAX_DETAIL_CHUNKS_PREVIEW = 20


class KnowledgeDocumentQuerySerializer(serializers.Serializer):
    """Validates query parameters for listing/filtering shared knowledge documents."""

    status = serializers.ChoiceField(
        choices=KnowledgeDocument.Status.choices,
        required=False,
        allow_blank=True,
    )
    category = serializers.ChoiceField(
        choices=KnowledgeDocument.Category.choices,
        required=False,
        allow_blank=True,
    )
    search = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=150,
    )


class KnowledgeDocumentUploadSerializer(serializers.ModelSerializer):
    """Validates multipart knowledge document uploads and handles concurrent duplicates safely."""

    title = serializers.CharField(required=True, allow_blank=False, max_length=255)
    description = serializers.CharField(required=False, allow_blank=True, default='')
    category = serializers.ChoiceField(
        choices=KnowledgeDocument.Category.choices,
        required=False,
        default=KnowledgeDocument.Category.GENERAL,
    )
    source_name = serializers.CharField(
        required=False, allow_blank=True, max_length=255, default=''
    )
    source_url = serializers.URLField(
        required=False, allow_blank=True, max_length=500, default=''
    )
    file = serializers.FileField(required=True, write_only=True)

    class Meta:
        model = KnowledgeDocument
        fields = (
            'title',
            'description',
            'category',
            'source_name',
            'source_url',
            'file',
        )

    def validate_title(self, value):
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError('Title must be at least 2 characters long.')
        return cleaned

    def validate_file(self, value):
        metadata = validate_knowledge_file(value)
        file_hash = compute_sha256(value)
        if KnowledgeDocument.objects.filter(file_hash=file_hash).exists():
            raise serializers.ValidationError(
                'A knowledge document with identical file content already exists.'
            )
        self._file_metadata = {
            **metadata,
            'file_hash': file_hash,
        }
        return value

    def create(self, validated_data):
        metadata = getattr(self, '_file_metadata', None)
        if metadata is None:
            file_obj = validated_data['file']
            metadata = {
                **validate_knowledge_file(file_obj),
                'file_hash': compute_sha256(file_obj),
            }

        instance = KnowledgeDocument(
            title=validated_data['title'],
            description=validated_data.get('description', '').strip(),
            category=validated_data.get('category', KnowledgeDocument.Category.GENERAL),
            source_name=validated_data.get('source_name', '').strip(),
            source_url=validated_data.get('source_url', '').strip(),
            file=validated_data['file'],
            original_filename=metadata['original_filename'],
            file_size=metadata['file_size'],
            file_hash=metadata['file_hash'],
            file_type=metadata['file_type'],
            status=KnowledgeDocument.Status.PENDING,
            created_by=validated_data.get('created_by'),
        )

        try:
            instance.save()
        except IntegrityError as exc:
            if instance.file and instance.file.name:
                safe_delete_storage_file(instance.file.storage, instance.file.name)
            raise serializers.ValidationError(
                {'file': 'A knowledge document with identical file content already exists.'}
            ) from exc

        return instance


class KnowledgeChunkPreviewSerializer(serializers.ModelSerializer):
    """Safe chunk representation without exposing raw vector arrays."""

    class Meta:
        model = KnowledgeChunk
        fields = (
            'id',
            'chunk_index',
            'content',
            'content_hash',
            'token_count',
            'embedding_model',
            'embedding_dimensions',
            'created_at',
        )
        read_only_fields = fields


class KnowledgeDocumentListSerializer(serializers.ModelSerializer):
    """Safe metadata summary for knowledge document list views."""

    created_by_email = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgeDocument
        fields = (
            'id',
            'title',
            'description',
            'category',
            'source_name',
            'source_url',
            'original_filename',
            'file_type',
            'file_size',
            'file_hash',
            'status',
            'total_chunks',
            'embedding_model',
            'embedding_dimensions',
            'text_truncated',
            'error_message',
            'created_by_email',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields

    def get_created_by_email(self, obj):
        return obj.created_by.email if obj.created_by else None


class KnowledgeDocumentDetailSerializer(KnowledgeDocumentListSerializer):
    """Detailed knowledge document representation with bounded chunk previews."""

    chunks = serializers.SerializerMethodField()
    chunks_truncated = serializers.SerializerMethodField()

    class Meta(KnowledgeDocumentListSerializer.Meta):
        fields = KnowledgeDocumentListSerializer.Meta.fields + ('chunks', 'chunks_truncated')
        read_only_fields = fields

    def get_chunks(self, obj):
        preview_qs = obj.chunks.order_by('chunk_index')[:MAX_DETAIL_CHUNKS_PREVIEW]
        return KnowledgeChunkPreviewSerializer(preview_qs, many=True).data

    def get_chunks_truncated(self, obj):
        return obj.total_chunks > MAX_DETAIL_CHUNKS_PREVIEW


class KnowledgeDocumentStatusSerializer(serializers.ModelSerializer):
    """Lightweight processing status representation for polling or status checks."""

    class Meta:
        model = KnowledgeDocument
        fields = (
            'id',
            'title',
            'status',
            'total_chunks',
            'embedding_model',
            'embedding_dimensions',
            'text_truncated',
            'error_message',
            'updated_at',
        )
        read_only_fields = fields


class KnowledgeRetrieveRequestSerializer(serializers.Serializer):
    """Validates semantic retrieval queries, top_k limits, and safe metadata filters."""

    query = serializers.CharField(
        required=True,
        allow_blank=False,
        max_length=1000,
    )
    top_k = serializers.IntegerField(
        required=False,
        default=DEFAULT_TOP_K,
        min_value=1,
        max_value=MAX_TOP_K,
    )
    document_id = serializers.UUIDField(required=False, allow_null=True)
    category = serializers.ChoiceField(
        choices=KnowledgeDocument.Category.choices,
        required=False,
        allow_blank=True,
    )
    file_type = serializers.ChoiceField(
        choices=KnowledgeDocument.FileType.choices,
        required=False,
        allow_blank=True,
    )

    def validate_query(self, value):
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError(
                'Query must contain at least 2 non-whitespace characters.'
            )
        return cleaned

    def validate_document_id(self, value):
        if value is None:
            return None
        if not KnowledgeDocument.objects.filter(
            pk=value,
            status=KnowledgeDocument.Status.COMPLETED,
        ).exists():
            raise serializers.ValidationError(
                'The specified document is not available for retrieval.'
            )
        return value


class KnowledgeRetrieveResultSerializer(serializers.Serializer):
    """Safe representation of a single retrieved knowledge chunk."""

    chunk_id = serializers.UUIDField(read_only=True)
    document_id = serializers.UUIDField(read_only=True)
    document_title = serializers.CharField(read_only=True)
    document_category = serializers.CharField(read_only=True)
    file_type = serializers.CharField(read_only=True)
    chunk_index = serializers.IntegerField(read_only=True)
    content = serializers.CharField(read_only=True)
    token_count = serializers.IntegerField(read_only=True)
    similarity = serializers.FloatField(read_only=True)


class KnowledgeRetrieveResponseSerializer(serializers.Serializer):
    """Structured response payload for semantic knowledge retrieval."""

    query = serializers.CharField(read_only=True)
    results = KnowledgeRetrieveResultSerializer(many=True, read_only=True)
    total_results = serializers.IntegerField(read_only=True)
