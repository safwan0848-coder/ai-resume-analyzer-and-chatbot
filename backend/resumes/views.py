from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Resume
from .serializers import (
    ResumeFileReplaceSerializer,
    ResumeSerializer,
    ResumeUpdateSerializer,
    ResumeUploadSerializer,
)
from .services import replace_resume_file

CONTENT_TYPE_BY_FILE_TYPE = {
    Resume.FileType.PDF: 'application/pdf',
    Resume.FileType.DOCX: (
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ),
}


class ResumePagination(PageNumberPagination):
    """Standard pagination for user resume lists."""

    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 50


class ResumeListCreateView(APIView):
    """List the authenticated user's resumes or upload a new resume."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        queryset = Resume.objects.filter(user=request.user)
        paginator = ResumePagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = ResumeSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = ResumeUploadSerializer(
            data=request.data,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)
        resume = serializer.save()
        return Response(
            ResumeSerializer(resume).data,
            status=status.HTTP_201_CREATED,
        )


class ResumeDetailView(APIView):
    """Retrieve, update metadata, or delete a specific resume owned by the user."""

    permission_classes = [IsAuthenticated]

    def get_object(self, request, resume_id):
        return get_object_or_404(Resume, id=resume_id, user=request.user)

    def get(self, request, resume_id):
        resume = self.get_object(request, resume_id)
        return Response(ResumeSerializer(resume).data, status=status.HTTP_200_OK)

    def patch(self, request, resume_id):
        resume = self.get_object(request, resume_id)
        serializer = ResumeUpdateSerializer(
            resume,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        updated_resume = serializer.save()
        return Response(
            ResumeSerializer(updated_resume).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, resume_id):
        resume = self.get_object(request, resume_id)
        resume.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResumeFileReplaceView(APIView):
    """Replace the stored file for an existing resume owned by the user."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def _replace(self, request, resume_id):
        get_object_or_404(Resume, id=resume_id, user=request.user)
        serializer = ResumeFileReplaceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated_resume = replace_resume_file(
            resume_id,
            request.user,
            serializer.validated_data['file'],
            serializer.file_metadata,
        )
        return Response(
            ResumeSerializer(updated_resume).data,
            status=status.HTTP_200_OK,
        )

    def put(self, request, resume_id):
        return self._replace(request, resume_id)

    def patch(self, request, resume_id):
        return self._replace(request, resume_id)


class ResumeDownloadView(APIView):
    """Serve an uploaded resume file after verifying user ownership."""

    permission_classes = [IsAuthenticated]

    def get(self, request, resume_id):
        resume = get_object_or_404(Resume, id=resume_id, user=request.user)
        content_type = CONTENT_TYPE_BY_FILE_TYPE.get(
            resume.file_type,
            'application/octet-stream',
        )

        try:
            file_handle = resume.file.open('rb')
        except (FileNotFoundError, OSError):
            return Response(
                {'detail': 'Resume file could not be found in storage.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        response = FileResponse(
            file_handle,
            as_attachment=True,
            filename=resume.original_filename,
            content_type=content_type,
        )
        response['X-Content-Type-Options'] = 'nosniff'
        return response
