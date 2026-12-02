from django.contrib import admin
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .admin import JobAdmin
from .models import Job

User = get_user_model()

VALID_DESCRIPTION = (
    'We are seeking a Senior Python Backend Engineer with strong Django, '
    'Django REST Framework, PostgreSQL, and REST API design experience.'
)


class JobModelTests(TestCase):
    """Tests for the Job model, defaults, ordering, and cascade deletion."""

    def setUp(self):
        self.user = User.objects.create_user(
            email='job_model@example.com',
            password='StrongPassword123!',
            first_name='Job',
            last_name='Owner',
        )

    def test_job_creation_defaults_ordering_and_admin(self):
        first = Job.objects.create(
            user=self.user,
            title='Backend Engineer',
            company_name='Acme Corp',
            description=VALID_DESCRIPTION,
        )
        second = Job.objects.create(
            user=self.user,
            title='Staff Engineer',
            company_name='Beta Labs',
            description=VALID_DESCRIPTION,
            work_mode=Job.WorkMode.REMOTE,
            status=Job.ApplicationStatus.APPLIED,
        )

        self.assertIsNotNone(first.id)
        self.assertEqual(first.status, Job.ApplicationStatus.SAVED)
        self.assertEqual(first.employment_type, Job.EmploymentType.FULL_TIME)
        self.assertEqual(first.work_mode, Job.WorkMode.ONSITE)
        self.assertEqual(first.skills, [])
        self.assertEqual(str(first), 'Backend Engineer at Acme Corp')

        jobs = list(Job.objects.filter(user=self.user))
        self.assertEqual(jobs[0].id, second.id)
        self.assertEqual(jobs[1].id, first.id)

        self.assertIn(Job, admin.site._registry)
        self.assertIsInstance(admin.site._registry[Job], JobAdmin)

    def test_user_deletion_cascades_jobs(self):
        Job.objects.create(
            user=self.user,
            title='Backend Engineer',
            company_name='Acme Corp',
            description=VALID_DESCRIPTION,
        )
        user_id = self.user.id
        self.user.delete()
        self.assertFalse(Job.objects.filter(user_id=user_id).exists())


class JobAPITests(APITestCase):
    """Tests for Job CRUD, validation, search, filtering, pagination, and security."""

    def setUp(self):
        self.list_create_url = reverse('jobs:job-list-create')
        self.user_a = User.objects.create_user(
            email='alice_jobs@example.com',
            password='StrongPassword123!',
            first_name='Alice',
            last_name='Smith',
        )
        self.user_b = User.objects.create_user(
            email='bob_jobs@example.com',
            password='StrongPassword123!',
            first_name='Bob',
            last_name='Jones',
        )
        self.valid_payload = {
            'title': 'Senior Python Engineer',
            'company_name': 'CareerMind Labs',
            'description': VALID_DESCRIPTION + ' ' + ('Additional details. ' * 10),
            'location': 'Remote - US',
            'employment_type': Job.EmploymentType.FULL_TIME,
            'work_mode': Job.WorkMode.REMOTE,
            'experience_level': '5+ years',
            'salary_range': '$140,000 - $170,000',
            'skills': ['Python', 'Django', 'python', 'PostgreSQL'],
            'source_url': 'https://jobs.example.com/123',
            'status': Job.ApplicationStatus.SAVED,
        }

    def _authenticate(self, user):
        refresh = RefreshToken.for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')

    def test_unauthenticated_access_rejected(self):
        self.assertEqual(
            self.client.get(self.list_create_url).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(
            self.client.post(self.list_create_url, self.valid_payload, format='json').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_create_list_preview_detail_update_and_delete(self):
        self._authenticate(self.user_a)

        # Create
        create_res = self.client.post(self.list_create_url, self.valid_payload, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        job_id = create_res.data['id']
        self.assertEqual(create_res.data['title'], 'Senior Python Engineer')
        self.assertEqual(create_res.data['skills'], ['Python', 'Django', 'PostgreSQL'])
        self.assertEqual(create_res.data['description'], self.valid_payload['description'].strip())

        # List returns lightweight description_preview, NOT full description
        list_res = self.client.get(self.list_create_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data['count'], 1)
        item = list_res.data['results'][0]
        self.assertIn('description_preview', item)
        self.assertNotIn('description', item)
        self.assertLessEqual(len(item['description_preview']), 160)
        self.assertTrue(item['description_preview'].endswith('...'))

        # Detail returns full description
        detail_url = reverse('jobs:job-detail', kwargs={'job_id': job_id})
        detail_res = self.client.get(detail_url)
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_res.data['description'], self.valid_payload['description'].strip())

        # Update
        patch_res = self.client.patch(
            detail_url,
            {'status': Job.ApplicationStatus.APPLIED, 'title': 'Lead Python Engineer'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['status'], Job.ApplicationStatus.APPLIED)
        self.assertEqual(patch_res.data['title'], 'Lead Python Engineer')

        # Delete
        del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Job.objects.filter(id=job_id).exists())

    def test_validation_rejects_invalid_inputs_and_unexpected_fields(self):
        self._authenticate(self.user_a)

        invalid_payloads = [
            {},
            {**self.valid_payload, 'title': '   '},
            {**self.valid_payload, 'company_name': ''},
            {**self.valid_payload, 'description': 'Too short description'},
            {**self.valid_payload, 'description': 'A' * 30001},
            {**self.valid_payload, 'source_url': 'javascript:alert(1)'},
            {**self.valid_payload, 'source_url': 'not-a-url'},
            {**self.valid_payload, 'status': 'UNKNOWN'},
            {**self.valid_payload, 'work_mode': 'SPACE'},
            {**self.valid_payload, 'employment_type': 'VOLUNTEER'},
            {**self.valid_payload, 'skills': 'Python'},
            {**self.valid_payload, 'skills': [123]},
            {**self.valid_payload, 'skills': ['S' * 61]},
            {**self.valid_payload, 'skills': [f'Skill{i}' for i in range(51)]},
            {**self.valid_payload, 'user': str(self.user_b.id)},
            {**self.valid_payload, 'unexpected': 'nope'},
        ]

        for payload in invalid_payloads:
            res = self.client.post(self.list_create_url, payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_cross_user_isolation(self):
        self._authenticate(self.user_a)
        create_res = self.client.post(self.list_create_url, self.valid_payload, format='json')
        job_id = create_res.data['id']
        detail_url = reverse('jobs:job-detail', kwargs={'job_id': job_id})

        self._authenticate(self.user_b)
        list_res = self.client.get(self.list_create_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data['count'], 0)

        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail_url, {'title': 'Hacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail_url).status_code, status.HTTP_404_NOT_FOUND)

    def test_search_filter_query_validation_and_pagination(self):
        self._authenticate(self.user_a)

        jobs_data = [
            {
                **self.valid_payload,
                'title': 'Django Backend Developer',
                'company_name': 'Alpha Tech',
                'location': 'Berlin',
                'work_mode': Job.WorkMode.HYBRID,
                'status': Job.ApplicationStatus.APPLIED,
            },
            {
                **self.valid_payload,
                'title': 'React Frontend Engineer',
                'company_name': 'Beta Cloud',
                'location': 'Remote',
                'work_mode': Job.WorkMode.REMOTE,
                'employment_type': Job.EmploymentType.CONTRACT,
                'status': Job.ApplicationStatus.INTERVIEWING,
            },
            {
                **self.valid_payload,
                'title': 'Platform Engineer',
                'company_name': 'Gamma Systems',
                'location': 'London',
                'work_mode': Job.WorkMode.ONSITE,
                'status': Job.ApplicationStatus.SAVED,
            },
        ]
        for payload in jobs_data:
            res = self.client.post(self.list_create_url, payload, format='json')
            self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        # Search
        search_res = self.client.get(f'{self.list_create_url}?search=Berlin')
        self.assertEqual(search_res.status_code, status.HTTP_200_OK)
        self.assertEqual(search_res.data['count'], 1)
        self.assertEqual(search_res.data['results'][0]['company_name'], 'Alpha Tech')

        # Filters
        filter_res = self.client.get(
            f'{self.list_create_url}?status=INTERVIEWING&work_mode=REMOTE&employment_type=CONTRACT'
        )
        self.assertEqual(filter_res.status_code, status.HTTP_200_OK)
        self.assertEqual(filter_res.data['count'], 1)
        self.assertEqual(filter_res.data['results'][0]['title'], 'React Frontend Engineer')

        # Invalid filter query parameter validated via JobQuerySerializer
        bad_filter = self.client.get(f'{self.list_create_url}?status=INVALID_STATUS')
        self.assertEqual(bad_filter.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('status', bad_filter.data)

        # Pagination
        page1 = self.client.get(f'{self.list_create_url}?page=1&page_size=2')
        self.assertEqual(page1.status_code, status.HTTP_200_OK)
        self.assertEqual(page1.data['count'], 3)
        self.assertEqual(len(page1.data['results']), 2)
        self.assertIsNotNone(page1.data['next'])

        page2 = self.client.get(f'{self.list_create_url}?page=2&page_size=2')
        self.assertEqual(page2.status_code, status.HTTP_200_OK)
        self.assertEqual(len(page2.data['results']), 1)

        invalid_page = self.client.get(f'{self.list_create_url}?page=99')
        self.assertEqual(invalid_page.status_code, status.HTTP_404_NOT_FOUND)
