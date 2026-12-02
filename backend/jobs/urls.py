from django.urls import path

from .views import JobDetailView, JobListCreateView

app_name = 'jobs'

urlpatterns = [
    path('', JobListCreateView.as_view(), name='job-list-create'),
    path('<uuid:job_id>/', JobDetailView.as_view(), name='job-detail'),
]
