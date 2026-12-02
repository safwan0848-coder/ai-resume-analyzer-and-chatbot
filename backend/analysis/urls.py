from django.urls import path

from .views import (
    AnalysisDetailView,
    AnalysisListCreateView,
    AnalysisRetryView,
    AnalysisStatusView,
)

app_name = 'analysis'

urlpatterns = [
    path('', AnalysisListCreateView.as_view(), name='analysis-list-create'),
    path('<uuid:analysis_id>/', AnalysisDetailView.as_view(), name='analysis-detail'),
    path(
        '<uuid:analysis_id>/status/',
        AnalysisStatusView.as_view(),
        name='analysis-status',
    ),
    path(
        '<uuid:analysis_id>/retry/',
        AnalysisRetryView.as_view(),
        name='analysis-retry',
    ),
]
