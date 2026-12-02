from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Job
from .serializers import (
    JobDetailSerializer,
    JobListSerializer,
    JobQuerySerializer,
    JobWriteSerializer,
)


class JobPagination(PageNumberPagination):
    """Standard pagination for user job listings."""

    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 50


class JobListCreateView(APIView):
    """List/search/filter the authenticated user's jobs or create a new job."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        query_serializer = JobQuerySerializer(data=request.query_params)
        query_serializer.is_valid(raise_exception=True)
        filters = query_serializer.validated_data

        queryset = Job.objects.filter(user=request.user)

        search = filters.get('search')
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(company_name__icontains=search)
                | Q(description__icontains=search)
                | Q(location__icontains=search)
            )

        if filters.get('status'):
            queryset = queryset.filter(status=filters['status'])
        if filters.get('work_mode'):
            queryset = queryset.filter(work_mode=filters['work_mode'])
        if filters.get('employment_type'):
            queryset = queryset.filter(employment_type=filters['employment_type'])

        paginator = JobPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = JobListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = JobWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        job = serializer.save(user=request.user)
        return Response(
            JobDetailSerializer(job).data,
            status=status.HTTP_201_CREATED,
        )


class JobDetailView(APIView):
    """Retrieve, update, or delete a specific job owned by the user."""

    permission_classes = [IsAuthenticated]

    def get_object(self, request, job_id):
        return get_object_or_404(Job, id=job_id, user=request.user)

    def get(self, request, job_id):
        job = self.get_object(request, job_id)
        return Response(JobDetailSerializer(job).data, status=status.HTTP_200_OK)

    def patch(self, request, job_id):
        job = self.get_object(request, job_id)
        serializer = JobWriteSerializer(job, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated_job = serializer.save()
        return Response(
            JobDetailSerializer(updated_job).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request, job_id):
        job = self.get_object(request, job_id)
        job.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
