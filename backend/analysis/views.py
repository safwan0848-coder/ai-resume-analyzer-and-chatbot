from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import ResumeAnalysis
from .providers import LLMProviderError, get_llm_provider
from .serializers import (
    ResumeAnalysisCreateSerializer,
    ResumeAnalysisDetailSerializer,
    ResumeAnalysisListSerializer,
    ResumeAnalysisQuerySerializer,
    ResumeAnalysisStatusSerializer,
)
from .services import AnalysisExecutionError, execute_resume_analysis


class AnalysisPagination(PageNumberPagination):
    """Standard pagination for user analysis history."""

    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 50


class AnalysisListCreateView(APIView):
    """List analysis history or synchronously run a new resume-versus-job analysis."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'analysis'

    def get_throttles(self):
        if self.request and self.request.method == 'POST':
            return super().get_throttles()
        return []

    def get(self, request):
        query_serializer = ResumeAnalysisQuerySerializer(data=request.query_params)
        query_serializer.is_valid(raise_exception=True)

        queryset = ResumeAnalysis.objects.filter(user=request.user)
        status_filter = query_serializer.validated_data.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)

        paginator = AnalysisPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = ResumeAnalysisListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = ResumeAnalysisCreateSerializer(
            data=request.data,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)

        resume = serializer.validated_data['resume']
        job = serializer.validated_data['job']

        try:
            provider = get_llm_provider()
        except LLMProviderError as exc:
            return Response(
                {'detail': str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        analysis = ResumeAnalysis.objects.create(
            user=request.user,
            resume=resume,
            job=job,
            status=ResumeAnalysis.Status.PENDING,
        )

        try:
            completed = execute_resume_analysis(analysis, resume, job, provider=provider)
        except AnalysisExecutionError as exc:
            return Response(
                {
                    'id': str(exc.analysis.id),
                    'status': exc.analysis.status,
                    'detail': exc.message,
                },
                status=exc.status_code,
            )

        return Response(
            ResumeAnalysisDetailSerializer(completed).data,
            status=status.HTTP_201_CREATED,
        )


class AnalysisDetailView(APIView):
    """Retrieve a specific analysis owned by the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request, analysis_id):
        analysis = get_object_or_404(ResumeAnalysis, id=analysis_id, user=request.user)
        return Response(
            ResumeAnalysisDetailSerializer(analysis).data,
            status=status.HTTP_200_OK,
        )


class AnalysisStatusView(APIView):
    """Retrieve current status for a specific analysis owned by the user."""

    permission_classes = [IsAuthenticated]

    def get(self, request, analysis_id):
        analysis = get_object_or_404(ResumeAnalysis, id=analysis_id, user=request.user)
        return Response(
            ResumeAnalysisStatusSerializer(analysis).data,
            status=status.HTTP_200_OK,
        )


class AnalysisRetryView(APIView):
    """Retry a FAILED analysis if the original linked Resume and Job still exist."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'analysis'

    def post(self, request, analysis_id):
        analysis = get_object_or_404(ResumeAnalysis, id=analysis_id, user=request.user)

        if analysis.status != ResumeAnalysis.Status.FAILED:
            return Response(
                {'detail': 'Only failed analyses can be retried.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            analysis.resume is None
            or analysis.job is None
            or analysis.resume.user_id != request.user.id
            or analysis.job.user_id != request.user.id
        ):
            return Response(
                {
                    'detail': (
                        'Cannot retry analysis because the original resume or job '
                        'has been deleted or is unavailable.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            provider = get_llm_provider()
            completed = execute_resume_analysis(
                analysis,
                analysis.resume,
                analysis.job,
                provider=provider,
            )
        except LLMProviderError as exc:
            return Response(
                {'detail': str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        except AnalysisExecutionError as exc:
            return Response(
                {
                    'id': str(exc.analysis.id),
                    'status': exc.analysis.status,
                    'detail': exc.message,
                },
                status=exc.status_code,
            )

        return Response(
            ResumeAnalysisDetailSerializer(completed).data,
            status=status.HTTP_200_OK,
        )
