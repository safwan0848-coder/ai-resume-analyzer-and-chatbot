import io
import shutil
import tempfile
import zipfile
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import RequestFactory, TestCase, override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Resume

User = get_user_model()


def make_pdf_bytes(body=b'Sample PDF content'):
    return b'%PDF-1.4\n' + body + b'\n%%EOF'


def make_docx_bytes():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(
            '[Content_Types].xml',
            '<?xml version="1.0" encoding="UTF-8"?><Types></Types>',
        )
        archive.writestr(
            'word/document.xml',
            '<?xml version="1.0" encoding="UTF-8"?><w:document></w:document>',
        )
    return buffer.getvalue()


def make_zip_bytes():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('readme.txt', 'Not a docx file')
    return buffer.getvalue()


class TempMediaMixin:
    """Isolates uploaded media files to a fresh temporary directory per test."""

    def setUp(self):
        super().setUp()
        self._temp_media_dir = tempfile.mkdtemp(prefix='careermind_test_media_')
        self._media_override = override_settings(MEDIA_ROOT=self._temp_media_dir)
        self._media_override.enable()

    def tearDown(self):
        self._media_override.disable()
        shutil.rmtree(self._temp_media_dir, ignore_errors=True)
        super().tearDown()


class ResumeModelTests(TempMediaMixin, TestCase):
    """Tests for the Resume model, ownership, timestamps, and ordering."""

    def setUp(self):
        super().setUp()
        self.user = User.objects.create_user(
            email='model_user@example.com',
            password='StrongPassword123!',
            first_name='Model',
            last_name='User',
        )

    def test_resume_creation_and_ordering(self):
        first = Resume.objects.create(
            user=self.user,
            title='First Resume',
            file=SimpleUploadedFile('first.pdf', make_pdf_bytes(), content_type='application/pdf'),
            original_filename='first.pdf',
            file_type=Resume.FileType.PDF,
            file_size=128,
        )
        second = Resume.objects.create(
            user=self.user,
            title='Second Resume',
            file=SimpleUploadedFile('second.docx', make_docx_bytes()),
            original_filename='second.docx',
            file_type=Resume.FileType.DOCX,
            file_size=256,
        )

        self.assertIsNotNone(first.id)
        self.assertIsNotNone(first.created_at)
        self.assertIsNotNone(first.updated_at)
        self.assertEqual(first.user, self.user)
        self.assertTrue(first.file.name.startswith(f'resumes/{self.user.id}/'))
        self.assertEqual(str(first), 'First Resume (PDF)')

        resumes = list(Resume.objects.filter(user=self.user))
        self.assertEqual(resumes[0].id, second.id)
        self.assertEqual(resumes[1].id, first.id)


class ResumeAPITests(TempMediaMixin, APITestCase):
    """Tests for Resume upload, validation, CRUD, download, and security."""

    def setUp(self):
        super().setUp()
        self.list_create_url = reverse('resumes:resume-list-create')
        self.user_a = User.objects.create_user(
            email='user_a@example.com',
            password='StrongPassword123!',
            first_name='Alice',
            last_name='Owner',
        )
        self.user_b = User.objects.create_user(
            email='user_b@example.com',
            password='StrongPassword123!',
            first_name='Bob',
            last_name='Other',
        )

    def _authenticate(self, user):
        refresh = RefreshToken.for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')

    def _upload_sample_resume(self, user, title='Python Developer Resume', filename='resume.pdf'):
        self._authenticate(user)
        if filename.endswith('.docx'):
            content = make_docx_bytes()
            ctype = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        else:
            content = make_pdf_bytes()
            ctype = 'application/pdf'
        uploaded = SimpleUploadedFile(filename, content, content_type=ctype)
        return self.client.post(
            self.list_create_url,
            {'title': title, 'file': uploaded},
            format='multipart',
        )

    def test_unauthenticated_access_rejected(self):
        response = self.client.get(self.list_create_url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        upload_res = self.client.post(self.list_create_url, {}, format='multipart')
        self.assertEqual(upload_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_upload_valid_pdf_and_docx(self):
        pdf_res = self._upload_sample_resume(self.user_a, 'Backend PDF', '../evil/path/my_resume.pdf')
        self.assertEqual(pdf_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pdf_res.data['title'], 'Backend PDF')
        self.assertEqual(pdf_res.data['original_filename'], 'my_resume.pdf')
        self.assertEqual(pdf_res.data['file_type'], 'PDF')
        self.assertGreater(pdf_res.data['file_size'], 0)
        self.assertIn('download_url', pdf_res.data)
        self.assertNotIn('media/', pdf_res.data['download_url'])

        docx_res = self._upload_sample_resume(self.user_a, 'Backend DOCX', 'cv.docx')
        self.assertEqual(docx_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(docx_res.data['file_type'], 'DOCX')

    def test_upload_rejects_invalid_files(self):
        self._authenticate(self.user_a)

        # Missing file
        missing_res = self.client.post(
            self.list_create_url,
            {'title': 'Missing File'},
            format='multipart',
        )
        self.assertEqual(missing_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('file', missing_res.data)

        # Empty file
        empty_file = SimpleUploadedFile('empty.pdf', b'', content_type='application/pdf')
        empty_res = self.client.post(
            self.list_create_url,
            {'title': 'Empty File', 'file': empty_file},
            format='multipart',
        )
        self.assertEqual(empty_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Unsupported extensions
        for bad_name, bad_bytes, bad_ctype in [
            ('script.js', b'console.log(1)', 'application/javascript'),
            ('malware.exe', b'MZ...', 'application/octet-stream'),
            ('page.html', b'<html></html>', 'text/html'),
            ('legacy.doc', b'old doc', 'application/msword'),
            ('archive.zip', make_zip_bytes(), 'application/zip'),
        ]:
            bad_file = SimpleUploadedFile(bad_name, bad_bytes, content_type=bad_ctype)
            res = self.client.post(
                self.list_create_url,
                {'title': 'Bad File', 'file': bad_file},
                format='multipart',
            )
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        # Misleading extension (EXE/text masquerading as PDF)
        fake_pdf = SimpleUploadedFile('fake.pdf', b'MZ_NOT_A_PDF', content_type='application/pdf')
        fake_pdf_res = self.client.post(
            self.list_create_url,
            {'title': 'Fake PDF', 'file': fake_pdf},
            format='multipart',
        )
        self.assertEqual(fake_pdf_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Plain ZIP masquerading as DOCX
        fake_docx = SimpleUploadedFile(
            'fake.docx',
            make_zip_bytes(),
            content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
        fake_docx_res = self.client.post(
            self.list_create_url,
            {'title': 'Fake DOCX', 'file': fake_docx},
            format='multipart',
        )
        self.assertEqual(fake_docx_res.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(RESUME_MAX_FILE_SIZE=64)
    def test_upload_rejects_oversized_file(self):
        self._authenticate(self.user_a)
        oversized = SimpleUploadedFile(
            'big.pdf',
            make_pdf_bytes(b'A' * 200),
            content_type='application/pdf',
        )
        res = self.client.post(
            self.list_create_url,
            {'title': 'Too Large', 'file': oversized},
            format='multipart',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('file', res.data)

    def test_list_and_owner_cannot_be_overridden(self):
        self._upload_sample_resume(self.user_a, 'Alice Resume')
        self._upload_sample_resume(self.user_b, 'Bob Resume')

        # Even if user_a sends user=user_b.id, it is ignored and owned by user_a
        self._authenticate(self.user_a)
        upload_with_spoofed_user = self.client.post(
            self.list_create_url,
            {
                'title': 'Spoof Attempt',
                'user': str(self.user_b.id),
                'file': SimpleUploadedFile('s.pdf', make_pdf_bytes(), content_type='application/pdf'),
            },
            format='multipart',
        )
        self.assertEqual(upload_with_spoofed_user.status_code, status.HTTP_201_CREATED)
        created = Resume.objects.get(id=upload_with_spoofed_user.data['id'])
        self.assertEqual(created.user_id, self.user_a.id)

        list_res = self.client.get(self.list_create_url)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data['count'], 2)
        titles = {item['title'] for item in list_res.data['results']}
        self.assertEqual(titles, {'Alice Resume', 'Spoof Attempt'})

    def test_retrieve_update_replace_download_and_delete_own_resume(self):
        upload_res = self._upload_sample_resume(self.user_a, 'Initial Title', 'initial.pdf')
        resume_id = upload_res.data['id']
        detail_url = reverse('resumes:resume-detail', kwargs={'resume_id': resume_id})
        replace_url = reverse('resumes:resume-file-replace', kwargs={'resume_id': resume_id})
        download_url = reverse('resumes:resume-download', kwargs={'resume_id': resume_id})

        # Retrieve
        get_res = self.client.get(detail_url)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_res.data['title'], 'Initial Title')

        # Update metadata
        patch_res = self.client.patch(detail_url, {'title': 'Updated Title'}, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['title'], 'Updated Title')

        # Unexpected field rejected
        bad_patch = self.client.patch(detail_url, {'file_type': 'DOCX'}, format='json')
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)

        # Replace file (on_commit executes cleanup of old file)
        old_resume = Resume.objects.get(id=resume_id)
        old_path = old_resume.file.name
        new_docx = SimpleUploadedFile(
            'replacement.docx',
            make_docx_bytes(),
            content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
        with self.captureOnCommitCallbacks(execute=True):
            replace_res = self.client.put(replace_url, {'file': new_docx}, format='multipart')
        self.assertEqual(replace_res.status_code, status.HTTP_200_OK)
        self.assertEqual(replace_res.data['file_type'], 'DOCX')
        self.assertEqual(replace_res.data['original_filename'], 'replacement.docx')

        old_resume.refresh_from_db()
        self.assertFalse(old_resume.file.storage.exists(old_path))
        self.assertTrue(old_resume.file.storage.exists(old_resume.file.name))

        # Download
        dl_res = self.client.get(download_url)
        self.assertEqual(dl_res.status_code, status.HTTP_200_OK)
        self.assertIn('replacement.docx', dl_res['Content-Disposition'])
        self.assertEqual(dl_res['X-Content-Type-Options'], 'nosniff')
        dl_res.close()

        # Delete (on_commit signal removes physical file)
        stored_path = old_resume.file.name
        with self.captureOnCommitCallbacks(execute=True):
            del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Resume.objects.filter(id=resume_id).exists())
        self.assertFalse(old_resume.file.storage.exists(stored_path))

    def test_cross_user_access_blocked(self):
        upload_res = self._upload_sample_resume(self.user_a, 'Private Resume', 'secret.pdf')
        resume_id = upload_res.data['id']

        detail_url = reverse('resumes:resume-detail', kwargs={'resume_id': resume_id})
        replace_url = reverse('resumes:resume-file-replace', kwargs={'resume_id': resume_id})
        download_url = reverse('resumes:resume-download', kwargs={'resume_id': resume_id})

        self._authenticate(self.user_b)

        self.assertEqual(self.client.get(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            self.client.patch(detail_url, {'title': 'Hacked'}, format='json').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.put(
                replace_url,
                {'file': SimpleUploadedFile('x.pdf', make_pdf_bytes(), content_type='application/pdf')},
                format='multipart',
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(self.client.delete(detail_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get(download_url).status_code, status.HTTP_404_NOT_FOUND)

    def test_invalid_replacement_and_storage_failure_preserve_existing_resume(self):
        upload_res = self._upload_sample_resume(self.user_a, 'Stable Resume', 'stable.pdf')
        resume_id = upload_res.data['id']
        replace_url = reverse('resumes:resume-file-replace', kwargs={'resume_id': resume_id})
        download_url = reverse('resumes:resume-download', kwargs={'resume_id': resume_id})

        resume = Resume.objects.get(id=resume_id)
        original_path = resume.file.name

        # Invalid replacement file leaves original intact
        bad_replace = self.client.put(
            replace_url,
            {'file': SimpleUploadedFile('bad.txt', b'plain text', content_type='text/plain')},
            format='multipart',
        )
        self.assertEqual(bad_replace.status_code, status.HTTP_400_BAD_REQUEST)
        resume.refresh_from_db()
        self.assertEqual(resume.file.name, original_path)
        self.assertTrue(resume.file.storage.exists(original_path))

        # Simulated DB failure during replacement cleans up new file and keeps old file
        valid_new = SimpleUploadedFile('new.pdf', make_pdf_bytes(b'new'), content_type='application/pdf')
        with patch.object(Resume, 'save', side_effect=RuntimeError('DB error')):
            with self.assertRaises(RuntimeError):
                self.client.put(replace_url, {'file': valid_new}, format='multipart')

        resume.refresh_from_db()
        self.assertEqual(resume.file.name, original_path)
        self.assertTrue(resume.file.storage.exists(original_path))

        # Missing file on disk during download returns clean 404 without crashing
        resume.file.storage.delete(original_path)
        missing_dl = self.client.get(download_url)
        self.assertEqual(missing_dl.status_code, status.HTTP_404_NOT_FOUND)
        self.assertIn('detail', missing_dl.data)

        # Deleting a record whose file is already missing on disk succeeds cleanly
        detail_url = reverse('resumes:resume-detail', kwargs={'resume_id': resume_id})
        with self.captureOnCommitCallbacks(execute=True):
            del_res = self.client.delete(detail_url)
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)

    @override_settings(RESUME_MAX_FILE_SIZE=50 * 1024)
    def test_file_size_error_formatting_below_1mb(self):
        self._authenticate(self.user_a)
        oversized = SimpleUploadedFile(
            'oversized.pdf',
            make_pdf_bytes(b'X' * (60 * 1024)),
            content_type='application/pdf',
        )
        res = self.client.post(
            self.list_create_url,
            {'title': 'Over 50KB', 'file': oversized},
            format='multipart',
        )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        msg = str(res.data['file'][0])
        self.assertIn('50 KB', msg)
        self.assertNotIn('0 MB', msg)

    def test_initial_upload_db_failure_cleans_up_stored_file(self):
        self._authenticate(self.user_a)
        pdf = SimpleUploadedFile(
            'fail_insert.pdf',
            make_pdf_bytes(b'insert failure test'),
            content_type='application/pdf',
        )

        with patch.object(Resume, 'save', side_effect=RuntimeError('DB insert error')):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    self.list_create_url,
                    {'title': 'Failed Upload', 'file': pdf},
                    format='multipart',
                )

        user_dir = f'resumes/{self.user_a.id}'
        if default_storage.exists(user_dir):
            _, files = default_storage.listdir(user_dir)
            self.assertEqual(files, [])

    def test_patch_replace_and_storage_failure_preserves_original(self):
        upload_res = self._upload_sample_resume(self.user_a, 'Patch Target', 'orig.pdf')
        resume_id = upload_res.data['id']
        replace_url = reverse('resumes:resume-file-replace', kwargs={'resume_id': resume_id})
        resume = Resume.objects.get(id=resume_id)
        original_path = resume.file.name

        # Storage save failure preserves original file and DB record
        failing_file = SimpleUploadedFile('fail.pdf', make_pdf_bytes(b'fail'), content_type='application/pdf')
        with patch.object(default_storage, 'save', side_effect=OSError('Disk full')):
            with self.assertRaises(OSError):
                self.client.patch(replace_url, {'file': failing_file}, format='multipart')

        resume.refresh_from_db()
        self.assertEqual(resume.file.name, original_path)
        self.assertTrue(default_storage.exists(original_path))

        # Valid PATCH replacement succeeds and cleans up old file on commit
        good_file = SimpleUploadedFile('patched.pdf', make_pdf_bytes(b'patched'), content_type='application/pdf')
        with self.captureOnCommitCallbacks(execute=True):
            patch_res = self.client.patch(replace_url, {'file': good_file}, format='multipart')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['original_filename'], 'patched.pdf')
        self.assertFalse(default_storage.exists(original_path))

    def test_pagination_and_invalid_page(self):
        for idx in range(3):
            self._upload_sample_resume(self.user_a, f'Resume {idx}', f'r{idx}.pdf')

        self._authenticate(self.user_a)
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

    def test_admin_single_and_bulk_deletion_cleans_up_files(self):
        r1_res = self._upload_sample_resume(self.user_a, 'Admin Single', 'a1.pdf')
        r2_res = self._upload_sample_resume(self.user_a, 'Admin Bulk 1', 'a2.pdf')
        r3_res = self._upload_sample_resume(self.user_a, 'Admin Bulk 2', 'a3.pdf')

        r1 = Resume.objects.get(id=r1_res.data['id'])
        r2 = Resume.objects.get(id=r2_res.data['id'])
        r3 = Resume.objects.get(id=r3_res.data['id'])
        p1, p2, p3 = r1.file.name, r2.file.name, r3.file.name

        model_admin = admin.site._registry[Resume]
        request = RequestFactory().post('/admin/resumes/resume/')
        request.user = self.user_a

        with self.captureOnCommitCallbacks(execute=True):
            model_admin.delete_model(request, r1)
        self.assertFalse(default_storage.exists(p1))

        with self.captureOnCommitCallbacks(execute=True):
            model_admin.delete_queryset(
                request,
                Resume.objects.filter(id__in=[r2.id, r3.id]),
            )
        self.assertFalse(default_storage.exists(p2))
        self.assertFalse(default_storage.exists(p3))

    def test_user_cascade_deletion_cleans_up_files(self):
        r1_res = self._upload_sample_resume(self.user_a, 'Cascade 1', 'c1.pdf')
        r2_res = self._upload_sample_resume(self.user_a, 'Cascade 2', 'c2.pdf')
        p1 = Resume.objects.get(id=r1_res.data['id']).file.name
        p2 = Resume.objects.get(id=r2_res.data['id']).file.name

        with self.captureOnCommitCallbacks(execute=True):
            self.user_a.delete()

        self.assertFalse(default_storage.exists(p1))
        self.assertFalse(default_storage.exists(p2))

    def test_storage_deletion_failure_does_not_corrupt_db_state(self):
        upload_res = self._upload_sample_resume(self.user_a, 'Storage Error', 'err.pdf')
        resume_id = upload_res.data['id']
        detail_url = reverse('resumes:resume-detail', kwargs={'resume_id': resume_id})

        with patch.object(default_storage, 'delete', side_effect=OSError('Permission denied')):
            with self.captureOnCommitCallbacks(execute=True):
                del_res = self.client.delete(detail_url)

        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Resume.objects.filter(id=resume_id).exists())
