from django.urls import path

from .views import (
    ResumeDetailView,
    ResumeDownloadView,
    ResumeFileReplaceView,
    ResumeListCreateView,
)

app_name = 'resumes'

urlpatterns = [
    path('', ResumeListCreateView.as_view(), name='resume-list-create'),
    path('<uuid:resume_id>/', ResumeDetailView.as_view(), name='resume-detail'),
    path(
        '<uuid:resume_id>/file/',
        ResumeFileReplaceView.as_view(),
        name='resume-file-replace',
    ),
    path(
        '<uuid:resume_id>/download/',
        ResumeDownloadView.as_view(),
        name='resume-download',
    ),
]
