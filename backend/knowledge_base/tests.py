import io
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import httpx
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, connection
from django.test import TestCase, override_settings
from docx import Document
from pypdf import PdfWriter
from rest_framework import status
from rest_framework.test import APITestCase

from .chunking import chunk_text, estimate_token_count
from .embeddings import (
    EmbeddingProviderError,
    MockEmbeddingProvider,
    OpenAIEmbeddingProvider,
    validate_embedding_vector,
)
from .models import DEFAULT_VECTOR_DIMENSIONS, KnowledgeChunk, KnowledgeDocument
from .services import KnowledgeProcessingError, process_knowledge_document

User = get_user_model()


def _create_txt_upload(filename='guide.txt', text='Python backend engineering requires clean API design and testing. ' * 4):
    return SimpleUploadedFile(filename, text.encode('utf-8'), content_type='text/plain')


def _create_docx_upload(filename='guide.docx', paragraphs=None):
    doc = Document()
    for para in paragraphs or [
        'Django REST Framework powers modular backend APIs with serializers and APIView.',
        'PostgreSQL with pgvector enables scalable vector storage for career knowledge.',
    ]:
        doc.add_paragraph(para)
    buffer = io.BytesIO()
    doc.save(buffer)
    buffer.seek(0)
    return SimpleUploadedFile(
        filename,
        buffer.read(),
        content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    )


def _create_pdf_upload(filename='guide.pdf', text='Software architecture and backend interview preparation guide for engineers.'):
    """Build a minimal valid PDF containing extractable text using a raw PDF stream."""
    safe_text = text.replace('(', '\\(').replace(')', '\\)')
    stream_content = f'BT /F1 12 Tf 72 720 Td ({safe_text}) Tj ET'.encode('latin-1')
    objects = [
        b'1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        b'2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
        b'3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
        f'4 0 obj\n<< /Length {len(stream_content)} >>\nstream\n'.encode('latin-1')
        + stream_content
        + b'\nendstream\nendobj\n',
        b'5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    ]
    pdf_bytes = bytearray(b'%PDF-1.4\n')
    offsets = []
    for obj in objects:
        offsets.append(len(pdf_bytes))
        pdf_bytes.extend(obj)
    xref_pos = len(pdf_bytes)
    pdf_bytes.extend(f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode('latin-1'))
    for offset in offsets:
        pdf_bytes.extend(f'{offset:010d} 00000 n \n'.encode('latin-1'))
    pdf_bytes.extend(
        f'trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n'.encode('latin-1')
    )
    return SimpleUploadedFile(filename, bytes(pdf_bytes), content_type='application/pdf')


def _create_blank_pdf_upload(filename='scanned.pdf'):
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buffer = io.BytesIO()
    writer.write(buffer)
    buffer.seek(0)
    return SimpleUploadedFile(filename, buffer.read(), content_type='application/pdf')


class KnowledgeChunkingTests(TestCase):
    def test_short_document_and_empty_input(self):
        self.assertEqual(chunk_text(''), [])
        self.assertEqual(chunk_text('   \n\n  '), [])

        chunks = chunk_text('Python uses dynamic typing and strong object models.', chunk_size=100, chunk_overlap=20)
        self.assertEqual(len(chunks), 1)
        self.assertEqual(chunks[0].chunk_index, 0)
        self.assertEqual(len(chunks[0].content_hash), 64)
        self.assertGreater(chunks[0].token_count, 0)

    def test_chunk_overlap_and_paragraph_boundaries(self):
        para1 = ' '.join(f'alpha{i}' for i in range(25))
        para2 = ' '.join(f'beta{i}' for i in range(25))
        text = f'{para1}\n\n{para2}'

        chunks = chunk_text(text, chunk_size=30, chunk_overlap=8)
        self.assertGreaterEqual(len(chunks), 2)
        self.assertEqual([c.chunk_index for c in chunks], list(range(len(chunks))))
        # Overlap should carry trailing tokens from chunk 0 into chunk 1
        last_words_chunk0 = chunks[0].content.split()[-3:]
        for word in last_words_chunk0:
            self.assertIn(word, chunks[1].content)

    def test_long_single_paragraph_splits_without_mid_word_breaks(self):
        long_para = ' '.join(f'tokenword{i}' for i in range(120))
        chunks = chunk_text(long_para, chunk_size=40, chunk_overlap=10)
        self.assertGreater(len(chunks), 2)
        for chunk in chunks:
            self.assertTrue(all(w.startswith('tokenword') for w in chunk.content.split()))
            self.assertGreater(chunk.token_count, 0)

    def test_token_count_differs_from_char_count(self):
        sample = 'Django REST Framework & PostgreSQL pgvector!'
        self.assertLess(estimate_token_count(sample), len(sample))


class KnowledgeEmbeddingTests(TestCase):
    def test_mock_provider_deterministic_and_normalized(self):
        provider = MockEmbeddingProvider(dimensions=DEFAULT_VECTOR_DIMENSIONS)
        vec1 = provider.embed_text('Career guidance for backend engineers')
        vec2 = provider.embed_text('Career guidance for backend engineers')
        vec3 = provider.embed_text('Different career topic')

        self.assertEqual(len(vec1), DEFAULT_VECTOR_DIMENSIONS)
        self.assertEqual(vec1, vec2)
        self.assertNotEqual(vec1, vec3)

    def test_validate_embedding_vector_rejects_wrong_dimensions_or_nan(self):
        with self.assertRaises(EmbeddingProviderError):
            validate_embedding_vector([0.1, 0.2], DEFAULT_VECTOR_DIMENSIONS)
        with self.assertRaises(EmbeddingProviderError):
            validate_embedding_vector([float('nan')] * DEFAULT_VECTOR_DIMENSIONS, DEFAULT_VECTOR_DIMENSIONS)

    @patch('knowledge_base.embeddings.httpx.Client')
    def test_openai_provider_batches_and_handles_errors(self, mock_client_cls):
        mock_client = MagicMock()
        mock_client_cls.return_value.__enter__.return_value = mock_client

        # Success batch
        ok_resp = MagicMock()
        ok_resp.status_code = 200
        ok_resp.json.return_value = {
            'data': [
                {'index': 0, 'embedding': [0.01] * DEFAULT_VECTOR_DIMENSIONS},
                {'index': 1, 'embedding': [0.02] * DEFAULT_VECTOR_DIMENSIONS},
            ]
        }
        mock_client.post.return_value = ok_resp

        provider = OpenAIEmbeddingProvider(
            api_key='test-key',
            batch_size=2,
            max_retries=1,
        )
        vectors = provider.embed_texts(['chunk one', 'chunk two'])
        self.assertEqual(len(vectors), 2)
        self.assertEqual(len(vectors[0]), DEFAULT_VECTOR_DIMENSIONS)

        # Wrong dimension in response
        bad_dim_resp = MagicMock()
        bad_dim_resp.status_code = 200
        bad_dim_resp.json.return_value = {'data': [{'index': 0, 'embedding': [0.1, 0.2]}]}
        mock_client.post.return_value = bad_dim_resp
        with self.assertRaises(EmbeddingProviderError):
            provider.embed_text('bad dims')

        # 429 rate limit exhaustion
        rate_resp = MagicMock()
        rate_resp.status_code = 429
        mock_client.post.return_value = rate_resp
        with patch('knowledge_base.embeddings.time.sleep'):
            with self.assertRaises(EmbeddingProviderError) as ctx:
                provider.embed_text('rate limited')
        self.assertEqual(ctx.exception.status_code, 429)

        # Timeout
        mock_client.post.side_effect = httpx.ReadTimeout('timed out')
        with patch('knowledge_base.embeddings.time.sleep'):
            with self.assertRaises(EmbeddingProviderError) as timeout_ctx:
                provider.embed_text('timeout')
        self.assertEqual(timeout_ctx.exception.status_code, 504)


class KnowledgeBaseModelAndServiceTests(TestCase):
    def setUp(self):
        self.media_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=self.media_dir,
            EMBEDDING_PROVIDER='mock',
            EMBEDDING_MODEL='mock-embedding-v1',
            EMBEDDING_DIMENSIONS=DEFAULT_VECTOR_DIMENSIONS,
        )
        self.override.enable()
        self.admin = User.objects.create_user(
            email='kbadmin@example.com',
            password='StrongPassword123!',
            first_name='KB',
            last_name='Admin',
            is_staff=True,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_dir, ignore_errors=True)

    def test_model_creation_and_chunk_relationship(self):
        doc = KnowledgeDocument.objects.create(
            title='System Design Basics',
            category=KnowledgeDocument.Category.PROGRAMMING_CONCEPTS,
            file=_create_txt_upload(),
            original_filename='guide.txt',
            file_size=120,
            file_hash='a' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
            created_by=self.admin,
        )
        chunk = KnowledgeChunk.objects.create(
            document=doc,
            chunk_index=0,
            content='Consistent hashing distributes keys evenly.',
            content_hash='b' * 64,
            token_count=6,
            embedding_model='mock-embedding-v1',
            embedding_dimensions=DEFAULT_VECTOR_DIMENSIONS,
            embedding=[0.01] * DEFAULT_VECTOR_DIMENSIONS,
        )
        self.assertEqual(doc.chunks.count(), 1)
        self.assertEqual(chunk.document, doc)

        # Unique (document, chunk_index) constraint
        with self.assertRaises(IntegrityError):
            KnowledgeChunk.objects.create(
                document=doc,
                chunk_index=0,
                content='Duplicate index',
                content_hash='c' * 64,
                token_count=2,
                embedding_model='mock-embedding-v1',
                embedding_dimensions=DEFAULT_VECTOR_DIMENSIONS,
                embedding=[0.01] * DEFAULT_VECTOR_DIMENSIONS,
            )

    def test_chunk_dimension_validation(self):
        doc = KnowledgeDocument.objects.create(
            title='Dimension Guard',
            file=_create_txt_upload(),
            original_filename='guide.txt',
            file_size=100,
            file_hash='d' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
            created_by=self.admin,
        )
        bad_chunk = KnowledgeChunk(
            document=doc,
            chunk_index=0,
            content='Invalid dimension check',
            content_hash='e' * 64,
            token_count=3,
            embedding_model='other-model',
            embedding_dimensions=512,
            embedding=[0.01] * 512,
        )
        with self.assertRaises(ValidationError):
            bad_chunk.clean()

    def test_processing_failure_marks_failed_and_transaction_rollback_leaves_no_partial_chunks(self):
        doc = KnowledgeDocument.objects.create(
            title='Rollback Test',
            file=_create_txt_upload('rollback.txt', 'Valid career engineering content repeated enough times. ' * 5),
            original_filename='rollback.txt',
            file_size=250,
            file_hash='f' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
            created_by=self.admin,
        )
        with patch('knowledge_base.services.KnowledgeChunk.objects.bulk_create', side_effect=RuntimeError('DB failure')):
            with self.assertRaises(KnowledgeProcessingError):
                process_knowledge_document(doc, provider=MockEmbeddingProvider())

        doc.refresh_from_db()
        self.assertEqual(doc.status, KnowledgeDocument.Status.FAILED)
        self.assertIn('unexpected internal error', doc.error_message.lower())
        self.assertEqual(KnowledgeChunk.objects.filter(document=doc).count(), 0)


class KnowledgeBaseAPITests(APITestCase):
    def setUp(self):
        self.media_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=self.media_dir,
            EMBEDDING_PROVIDER='mock',
            EMBEDDING_MODEL='mock-embedding-v1',
            EMBEDDING_DIMENSIONS=DEFAULT_VECTOR_DIMENSIONS,
        )
        self.override.enable()
        self.admin = User.objects.create_user(
            email='admin@example.com',
            password='StrongPassword123!',
            first_name='Admin',
            last_name='User',
            is_staff=True,
        )
        self.regular_user = User.objects.create_user(
            email='member@example.com',
            password='StrongPassword123!',
            first_name='Normal',
            last_name='Member',
            is_staff=False,
        )
        self.list_url = '/api/knowledge-base/documents/'

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_dir, ignore_errors=True)

    def test_permissions_reject_unauthenticated_and_non_admin_users(self):
        # Unauthenticated -> 401
        res_anon = self.client.get(self.list_url)
        self.assertEqual(res_anon.status_code, status.HTTP_401_UNAUTHORIZED)

        # Authenticated normal user -> 403 on list & upload
        self.client.force_authenticate(user=self.regular_user)
        res_user_list = self.client.get(self.list_url)
        self.assertEqual(res_user_list.status_code, status.HTTP_403_FORBIDDEN)

        res_user_upload = self.client.post(
            self.list_url,
            {'title': 'Unauthorized Doc', 'file': _create_txt_upload()},
            format='multipart',
        )
        self.assertEqual(res_user_upload.status_code, status.HTTP_403_FORBIDDEN)

    def test_upload_txt_pdf_docx_and_duplicate_rejection(self):
        self.client.force_authenticate(user=self.admin)

        # TXT upload
        txt_file = _create_txt_upload('career_txt.txt')
        res_txt = self.client.post(
            self.list_url,
            {'title': 'TXT Career Guide', 'category': 'CAREER_GUIDANCE', 'file': txt_file},
            format='multipart',
        )
        self.assertEqual(res_txt.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_txt.data['status'], 'COMPLETED')
        self.assertGreater(res_txt.data['total_chunks'], 0)
        self.assertNotIn('embedding', res_txt.data['chunks'][0])

        # Duplicate file content rejected
        dup_txt = _create_txt_upload('career_txt_copy.txt')
        res_dup = self.client.post(
            self.list_url,
            {'title': 'Duplicate TXT Guide', 'file': dup_txt},
            format='multipart',
        )
        self.assertEqual(res_dup.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('file', res_dup.data)

        # DOCX upload
        res_docx = self.client.post(
            self.list_url,
            {'title': 'DOCX Architecture Guide', 'file': _create_docx_upload()},
            format='multipart',
        )
        self.assertEqual(res_docx.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_docx.data['file_type'], 'DOCX')

        # PDF upload
        res_pdf = self.client.post(
            self.list_url,
            {'title': 'PDF Interview Guide', 'file': _create_pdf_upload()},
            format='multipart',
        )
        self.assertEqual(res_pdf.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_pdf.data['file_type'], 'PDF')

    def test_invalid_empty_corrupted_and_scanned_pdf_rejections(self):
        self.client.force_authenticate(user=self.admin)

        # Empty file
        empty_file = SimpleUploadedFile('empty.txt', b'', content_type='text/plain')
        res_empty = self.client.post(
            self.list_url,
            {'title': 'Empty File', 'file': empty_file},
            format='multipart',
        )
        self.assertEqual(res_empty.status_code, status.HTTP_400_BAD_REQUEST)

        # Corrupted PDF (valid header, invalid structure)
        bad_pdf = SimpleUploadedFile('corrupt.pdf', b'%PDF-1.4\nnot-a-valid-pdf', content_type='application/pdf')
        res_corrupt = self.client.post(
            self.list_url,
            {'title': 'Corrupt PDF', 'file': bad_pdf},
            format='multipart',
        )
        self.assertEqual(res_corrupt.status_code, status.HTTP_422_UNPROCESSABLE_ENTITY)
        self.assertEqual(res_corrupt.data['status'], 'FAILED')

        # Scanned/blank PDF
        res_scanned = self.client.post(
            self.list_url,
            {'title': 'Scanned PDF', 'file': _create_blank_pdf_upload()},
            format='multipart',
        )
        self.assertEqual(res_scanned.status_code, status.HTTP_422_UNPROCESSABLE_ENTITY)
        self.assertIn('OCR', res_scanned.data['detail'])

    def test_reprocess_replaces_chunks_and_delete_cleans_up_chunks_and_file(self):
        self.client.force_authenticate(user=self.admin)

        res = self.client.post(
            self.list_url,
            {'title': 'Reprocess & Delete Guide', 'file': _create_txt_upload()},
            format='multipart',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        doc_id = res.data['id']
        doc = KnowledgeDocument.objects.get(id=doc_id)
        stored_path = Path(doc.file.path)
        self.assertTrue(stored_path.exists())
        old_chunk_ids = list(doc.chunks.values_list('id', flat=True))

        # Status endpoint
        res_status = self.client.get(f'{self.list_url}{doc_id}/status/')
        self.assertEqual(res_status.status_code, status.HTTP_200_OK)
        self.assertEqual(res_status.data['status'], 'COMPLETED')

        # Reprocess
        res_reprocess = self.client.post(f'{self.list_url}{doc_id}/reprocess/')
        self.assertEqual(res_reprocess.status_code, status.HTTP_200_OK)
        new_chunk_ids = list(KnowledgeChunk.objects.filter(document_id=doc_id).values_list('id', flat=True))
        self.assertEqual(len(new_chunk_ids), len(old_chunk_ids))
        self.assertTrue(set(old_chunk_ids).isdisjoint(set(new_chunk_ids)))

        # Non-admin cannot delete
        self.client.force_authenticate(user=self.regular_user)
        res_forbidden_del = self.client.delete(f'{self.list_url}{doc_id}/')
        self.assertEqual(res_forbidden_del.status_code, status.HTTP_403_FORBIDDEN)

        # Admin delete removes DB doc, chunks, and physical file on commit
        self.client.force_authenticate(user=self.admin)
        with self.captureOnCommitCallbacks(execute=True):
            res_del = self.client.delete(f'{self.list_url}{doc_id}/')
        self.assertEqual(res_del.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(KnowledgeDocument.objects.filter(id=doc_id).exists())
        self.assertEqual(KnowledgeChunk.objects.filter(document_id=doc_id).count(), 0)
        self.assertFalse(stored_path.exists())

    def test_staff_only_access_for_detail_chunks_status_reprocess_and_delete(self):
        self.client.force_authenticate(user=self.admin)
        res = self.client.post(
            self.list_url,
            {'title': 'Staff Guard Doc', 'file': _create_txt_upload('guard.txt')},
            format='multipart',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        doc_id = res.data['id']

        endpoints = [
            ('get', f'{self.list_url}{doc_id}/'),
            ('get', f'{self.list_url}{doc_id}/chunks/'),
            ('get', f'{self.list_url}{doc_id}/status/'),
            ('post', f'{self.list_url}{doc_id}/reprocess/'),
            ('delete', f'{self.list_url}{doc_id}/'),
        ]

        self.client.force_authenticate(user=None)
        for method, url in endpoints:
            resp = getattr(self.client, method)(url)
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.regular_user)
        for method, url in endpoints:
            resp = getattr(self.client, method)(url)
            self.assertEqual(resp.status_code, status.HTTP_403_FORBIDDEN)

    def test_detail_preview_bounded_and_paginated_chunks_endpoint(self):
        self.client.force_authenticate(user=self.admin)
        long_text = '\n\n'.join(
            f'Paragraph {i}: ' + (' '.join(f'word{i}_{j}' for j in range(30)))
            for i in range(28)
        )
        with override_settings(KNOWLEDGE_CHUNK_SIZE=35, KNOWLEDGE_CHUNK_OVERLAP=5):
            res = self.client.post(
                self.list_url,
                {'title': 'Many Chunks Doc', 'file': _create_txt_upload('many.txt', long_text)},
                format='multipart',
            )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        doc_id = res.data['id']
        self.assertGreater(res.data['total_chunks'], 20)
        self.assertEqual(len(res.data['chunks']), 20)
        self.assertTrue(res.data['chunks_truncated'])

        chunks_res = self.client.get(f'{self.list_url}{doc_id}/chunks/?page=2&page_size=15')
        self.assertEqual(chunks_res.status_code, status.HTTP_200_OK)
        self.assertEqual(chunks_res.data['count'], res.data['total_chunks'])
        self.assertGreater(len(chunks_res.data['results']), 0)
        self.assertNotIn('embedding', chunks_res.data['results'][0])

    def test_duplicate_upload_integrity_error_race_cleans_up_file(self):
        self.client.force_authenticate(user=self.admin)
        with patch.object(KnowledgeDocument, 'save', side_effect=IntegrityError('duplicate file_hash')):
            res = self.client.post(
                self.list_url,
                {'title': 'Race Duplicate', 'file': _create_txt_upload('race.txt')},
                format='multipart',
            )
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('file', res.data)
        kb_files = list(Path(self.media_dir).rglob('*'))
        self.assertEqual([p for p in kb_files if p.is_file()], [])


class KnowledgeEnvironmentAndSecurityTests(TestCase):
    def test_dotenv_loading_and_env_precedence(self):
        import os
        from dotenv import load_dotenv

        with tempfile.TemporaryDirectory() as tmpdir:
            env_path = Path(tmpdir) / '.env'
            env_path.write_text(
                'KB_TEST_FROM_FILE=from_dotenv\nKB_TEST_OVERRIDE=from_dotenv\n',
                encoding='utf-8',
            )
            with patch.dict(os.environ, {'KB_TEST_OVERRIDE': 'from_host'}, clear=False):
                os.environ.pop('KB_TEST_FROM_FILE', None)
                load_dotenv(env_path, override=False)
                self.assertEqual(os.environ.get('KB_TEST_FROM_FILE'), 'from_dotenv')
                self.assertEqual(os.environ.get('KB_TEST_OVERRIDE'), 'from_host')
                os.environ.pop('KB_TEST_FROM_FILE', None)

    def test_missing_production_secret_key_raises_improperly_configured(self):
        import os
        import subprocess
        import sys

        env = os.environ.copy()
        env['DJANGO_DEBUG'] = 'False'
        env.pop('DJANGO_SECRET_KEY', None)
        backend_dir = str(Path(__file__).resolve().parent.parent)
        proc = subprocess.run(
            [sys.executable, '-c', 'import config.settings'],
            cwd=backend_dir,
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn('DJANGO_SECRET_KEY', proc.stderr)

    def test_filename_sanitization_windows_and_linux_paths(self):
        from .extractors import sanitize_original_filename

        self.assertEqual(
            sanitize_original_filename(r'C:\Users\alice\Documents\career_guide.pdf'),
            'career_guide.pdf',
        )
        self.assertEqual(
            sanitize_original_filename('/var/tmp/uploads/interview_prep.txt'),
            'interview_prep.txt',
        )
        self.assertEqual(sanitize_original_filename('../../../..'), 'document')

    def test_docx_zip_security_limits(self):
        import zipfile
        from .extractors import MAX_DOCX_ZIP_ENTRIES, validate_knowledge_file

        # Excessive ZIP entry count
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr('[Content_Types].xml', '<Types/>')
            zf.writestr('word/document.xml', '<w:document/>')
            for i in range(MAX_DOCX_ZIP_ENTRIES + 5):
                zf.writestr(f'word/extra_{i}.txt', 'x')
        buf.seek(0)
        many_entries_file = SimpleUploadedFile(
            'many_entries.docx',
            buf.read(),
            content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
        with self.assertRaises(Exception) as ctx:
            validate_knowledge_file(many_entries_file)
        self.assertIn('too many entries', str(ctx.exception))

        # Excessive uncompressed size (ZIP bomb simulation via high-compression zeros)
        bomb_buf = io.BytesIO()
        with zipfile.ZipFile(bomb_buf, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr('[Content_Types].xml', '<Types/>')
            zf.writestr('word/document.xml', b'A' * (51 * 1024 * 1024))
        bomb_buf.seek(0)
        bomb_file = SimpleUploadedFile(
            'bomb.docx',
            bomb_buf.read(),
            content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
        with self.assertRaises(Exception) as bomb_ctx:
            validate_knowledge_file(bomb_file)
        self.assertIn('uncompressed content exceeds', str(bomb_ctx.exception))

    def test_embedding_response_index_validation(self):
        provider = OpenAIEmbeddingProvider(api_key='test-key', max_retries=0)
        valid_vec_a = [0.01] * DEFAULT_VECTOR_DIMENSIONS
        valid_vec_b = [0.02] * DEFAULT_VECTOR_DIMENSIONS

        with patch('knowledge_base.embeddings.httpx.Client') as mock_client_cls:
            mock_client = MagicMock()
            mock_client_cls.return_value.__enter__.return_value = mock_client

            # Out-of-order indices restored to input order
            reordered_resp = MagicMock()
            reordered_resp.status_code = 200
            reordered_resp.json.return_value = {
                'data': [
                    {'index': 1, 'embedding': valid_vec_b},
                    {'index': 0, 'embedding': valid_vec_a},
                ]
            }
            mock_client.post.return_value = reordered_resp
            result = provider.embed_texts(['first', 'second'])
            self.assertEqual(result[0], valid_vec_a)
            self.assertEqual(result[1], valid_vec_b)

            # Duplicate indices rejected
            dup_resp = MagicMock()
            dup_resp.status_code = 200
            dup_resp.json.return_value = {
                'data': [
                    {'index': 0, 'embedding': valid_vec_a},
                    {'index': 0, 'embedding': valid_vec_b},
                ]
            }
            mock_client.post.return_value = dup_resp
            with self.assertRaises(EmbeddingProviderError):
                provider.embed_texts(['first', 'second'])

            # Missing / out-of-range index rejected
            oob_resp = MagicMock()
            oob_resp.status_code = 200
            oob_resp.json.return_value = {
                'data': [
                    {'index': 0, 'embedding': valid_vec_a},
                    {'index': 5, 'embedding': valid_vec_b},
                ]
            }
            mock_client.post.return_value = oob_resp
            with self.assertRaises(EmbeddingProviderError):
                provider.embed_texts(['first', 'second'])

            # Boolean / non-integer index rejected
            bool_resp = MagicMock()
            bool_resp.status_code = 200
            bool_resp.json.return_value = {
                'data': [{'index': True, 'embedding': valid_vec_a}]
            }
            mock_client.post.return_value = bool_resp
            with self.assertRaises(EmbeddingProviderError):
                provider.embed_texts(['first'])

    def test_django_admin_restrictions_and_safe_deletion(self):
        from django.contrib.admin.sites import AdminSite
        from django.test import RequestFactory
        from .admin import KnowledgeChunkAdmin, KnowledgeDocumentAdmin

        media_dir = tempfile.mkdtemp()
        try:
            with override_settings(MEDIA_ROOT=media_dir):
                admin_user = User.objects.create_user(
                    email='super@example.com',
                    password='StrongPassword123!',
                    first_name='Super',
                    last_name='Admin',
                    is_staff=True,
                    is_superuser=True,
                )
                req = RequestFactory().get('/admin/')
                req.user = admin_user

                doc_admin = KnowledgeDocumentAdmin(KnowledgeDocument, AdminSite())
                chunk_admin = KnowledgeChunkAdmin(KnowledgeChunk, AdminSite())

                self.assertFalse(doc_admin.has_add_permission(req))
                self.assertFalse(doc_admin.has_change_permission(req))
                self.assertFalse(chunk_admin.has_add_permission(req))
                self.assertFalse(chunk_admin.has_change_permission(req))
                self.assertFalse(chunk_admin.has_delete_permission(req))
                self.assertIn('embedding', chunk_admin.exclude)

                doc = KnowledgeDocument.objects.create(
                    title='Admin Delete Test',
                    file=_create_txt_upload('adm.txt'),
                    original_filename='adm.txt',
                    file_size=120,
                    file_hash='9' * 64,
                    file_type=KnowledgeDocument.FileType.TXT,
                    created_by=admin_user,
                )
                stored_path = Path(doc.file.path)
                self.assertTrue(stored_path.exists())
                with self.captureOnCommitCallbacks(execute=True):
                    doc_admin.delete_model(req, doc)
                self.assertFalse(KnowledgeDocument.objects.filter(pk=doc.pk).exists())
                self.assertFalse(stored_path.exists())
        finally:
            shutil.rmtree(media_dir, ignore_errors=True)


class KnowledgeConcurrencyAndReprocessTests(TestCase):
    """
    Tests atomic claim ownership, failed reprocessing preservation, and delete-during-processing.
    Note: True multi-connection row locking (SELECT FOR UPDATE) is enforced on PostgreSQL;
    these tests verify atomic conditional-update ownership and transaction rollback semantics.
    """

    def setUp(self):
        self.media_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=self.media_dir,
            EMBEDDING_PROVIDER='mock',
            EMBEDDING_MODEL='mock-embedding-v1',
            EMBEDDING_DIMENSIONS=DEFAULT_VECTOR_DIMENSIONS,
        )
        self.override.enable()

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_dir, ignore_errors=True)

    def test_failed_reprocessing_preserves_previously_completed_chunks(self):
        doc = KnowledgeDocument.objects.create(
            title='Reprocess Rollback Preservation',
            file=_create_txt_upload(
                'preserve.txt',
                'First paragraph about Python APIs. ' * 5 + '\n\n' + 'Second paragraph about SQL indexing. ' * 5,
            ),
            original_filename='preserve.txt',
            file_size=350,
            file_hash='7' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
        )
        process_knowledge_document(doc, provider=MockEmbeddingProvider())
        original_chunks = list(
            KnowledgeChunk.objects.filter(document=doc)
            .order_by('chunk_index')
            .values_list('id', 'content')
        )
        self.assertGreater(len(original_chunks), 0)

        with patch('knowledge_base.services.KnowledgeChunk.objects.bulk_create', side_effect=RuntimeError('Simulated DB error')):
            with self.assertRaises(KnowledgeProcessingError):
                process_knowledge_document(doc, provider=MockEmbeddingProvider())

        doc.refresh_from_db()
        self.assertEqual(doc.status, KnowledgeDocument.Status.FAILED)
        self.assertIn('unexpected internal error', doc.error_message.lower())
        self.assertIsNone(doc.processing_token)

        preserved_chunks = list(
            KnowledgeChunk.objects.filter(document=doc)
            .order_by('chunk_index')
            .values_list('id', 'content')
        )
        self.assertEqual(preserved_chunks, original_chunks)

    def test_concurrent_processing_claim_rejects_second_caller(self):
        doc = KnowledgeDocument.objects.create(
            title='Concurrent Claim Guard',
            file=_create_txt_upload('concurrent.txt'),
            original_filename='concurrent.txt',
            file_size=120,
            file_hash='8' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
        )

        class NestedConcurrentProvider(MockEmbeddingProvider):
            def embed_texts(self_inner, texts):
                # While owner 1 holds PROCESSING claim, owner 2 must be rejected with 409
                with self.assertRaises(KnowledgeProcessingError) as ctx:
                    process_knowledge_document(
                        KnowledgeDocument.objects.get(pk=doc.pk),
                        provider=MockEmbeddingProvider(),
                    )
                self.assertEqual(ctx.exception.status_code, 409)
                return super().embed_texts(texts)

        completed = process_knowledge_document(doc, provider=NestedConcurrentProvider())
        self.assertEqual(completed.status, KnowledgeDocument.Status.COMPLETED)
        self.assertIsNone(completed.processing_token)

    def test_document_deleted_during_processing_exits_safely(self):
        doc = KnowledgeDocument.objects.create(
            title='Delete During Processing',
            file=_create_txt_upload('delete_mid.txt'),
            original_filename='delete_mid.txt',
            file_size=120,
            file_hash='6' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
        )

        class DeletingProvider(MockEmbeddingProvider):
            def embed_texts(self_inner, texts):
                KnowledgeDocument.objects.filter(pk=doc.pk).delete()
                return super().embed_texts(texts)

        with self.assertRaises(KnowledgeProcessingError) as ctx:
            process_knowledge_document(doc, provider=DeletingProvider())
        self.assertEqual(ctx.exception.status_code, 404)
        self.assertEqual(KnowledgeChunk.objects.filter(document_id=doc.pk).count(), 0)

    def test_processing_started_at_set_during_processing_and_cleared_on_completion_and_failure(self):
        from django.utils import timezone

        doc = KnowledgeDocument.objects.create(
            title='Started At Lifecycle',
            file=_create_txt_upload('lifecycle.txt'),
            original_filename='lifecycle.txt',
            file_size=120,
            file_hash='2' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
        )
        self.assertIsNone(doc.processing_started_at)

        observed_started_at = []

        class InspectingProvider(MockEmbeddingProvider):
            def embed_texts(self_inner, texts):
                fresh = KnowledgeDocument.objects.get(pk=doc.pk)
                observed_started_at.append(fresh.processing_started_at)
                return super().embed_texts(texts)

        completed = process_knowledge_document(doc, provider=InspectingProvider())
        self.assertEqual(len(observed_started_at), 1)
        self.assertIsNotNone(observed_started_at[0])
        self.assertEqual(completed.status, KnowledgeDocument.Status.COMPLETED)
        self.assertIsNone(completed.processing_started_at)
        self.assertIsNone(completed.processing_token)

        class FailingProvider(MockEmbeddingProvider):
            def embed_texts(self_inner, texts):
                raise EmbeddingProviderError('Simulated failure', status_code=502)

        with self.assertRaises(KnowledgeProcessingError):
            process_knowledge_document(completed, provider=FailingProvider())
        completed.refresh_from_db()
        self.assertEqual(completed.status, KnowledgeDocument.Status.FAILED)
        self.assertIsNone(completed.processing_started_at)
        self.assertIsNone(completed.processing_token)

    def test_expired_processing_claim_can_be_recovered_with_new_token(self):
        import uuid
        from datetime import timedelta
        from django.utils import timezone

        old_token = uuid.uuid4()
        expired_time = timezone.now() - timedelta(seconds=1200)
        doc = KnowledgeDocument.objects.create(
            title='Expired Worker Recovery',
            file=_create_txt_upload('expired.txt'),
            original_filename='expired.txt',
            file_size=120,
            file_hash='3' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
            status=KnowledgeDocument.Status.PROCESSING,
            processing_token=old_token,
            processing_started_at=expired_time,
        )

        observed_tokens = []

        class TokenCheckingProvider(MockEmbeddingProvider):
            def embed_texts(self_inner, texts):
                fresh = KnowledgeDocument.objects.get(pk=doc.pk)
                observed_tokens.append(fresh.processing_token)
                return super().embed_texts(texts)

        with override_settings(KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS=900):
            recovered = process_knowledge_document(doc, provider=TokenCheckingProvider())

        self.assertEqual(len(observed_tokens), 1)
        self.assertNotEqual(observed_tokens[0], old_token)
        self.assertEqual(recovered.status, KnowledgeDocument.Status.COMPLETED)
        self.assertIsNone(recovered.processing_token)
        self.assertIsNone(recovered.processing_started_at)
        self.assertGreater(recovered.total_chunks, 0)

    def test_recovery_ignores_old_updated_at_when_processing_started_at_is_active_or_null(self):
        import uuid
        from datetime import timedelta
        from django.utils import timezone

        now = timezone.now()
        old_updated = now - timedelta(hours=2)

        # Case 1: active processing_started_at must NOT be reclaimed even if updated_at was old
        active_doc = KnowledgeDocument.objects.create(
            title='Active Not Expired',
            file=_create_txt_upload('active.txt'),
            original_filename='active.txt',
            file_size=120,
            file_hash='4' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
            status=KnowledgeDocument.Status.PROCESSING,
            processing_token=uuid.uuid4(),
            processing_started_at=now - timedelta(seconds=30),
        )
        KnowledgeDocument.objects.filter(pk=active_doc.pk).update(updated_at=old_updated)

        with override_settings(KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS=900):
            with self.assertRaises(KnowledgeProcessingError) as ctx:
                process_knowledge_document(active_doc, provider=MockEmbeddingProvider())
        self.assertEqual(ctx.exception.status_code, 409)

        # Case 2: PROCESSING with null processing_started_at must NOT be reclaimed blindly
        null_started_doc = KnowledgeDocument.objects.create(
            title='Null Started At',
            file=_create_txt_upload('null_started.txt'),
            original_filename='null_started.txt',
            file_size=120,
            file_hash='5' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
            status=KnowledgeDocument.Status.PROCESSING,
            processing_token=uuid.uuid4(),
            processing_started_at=None,
        )
        KnowledgeDocument.objects.filter(pk=null_started_doc.pk).update(updated_at=old_updated)

        with override_settings(KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS=900):
            with self.assertRaises(KnowledgeProcessingError) as null_ctx:
                process_knowledge_document(null_started_doc, provider=MockEmbeddingProvider())
        self.assertEqual(null_ctx.exception.status_code, 409)

    def test_old_worker_cannot_save_chunks_or_overwrite_after_losing_ownership(self):
        from datetime import timedelta
        from django.utils import timezone

        doc = KnowledgeDocument.objects.create(
            title='Stale Worker Superseded',
            file=_create_txt_upload('superseded.txt', 'Unique content for stale worker ownership verification. ' * 4),
            original_filename='superseded.txt',
            file_size=240,
            file_hash='a1' * 32,
            file_type=KnowledgeDocument.FileType.TXT,
        )

        class OldWorkerSupersededProvider(MockEmbeddingProvider):
            def embed_texts(self_inner, texts):
                # Simulate worker 1 stalling past timeout, and worker 2 recovering the expired claim
                KnowledgeDocument.objects.filter(pk=doc.pk).update(
                    processing_started_at=timezone.now() - timedelta(seconds=1200)
                )
                with override_settings(KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS=600):
                    recovered = process_knowledge_document(
                        KnowledgeDocument.objects.get(pk=doc.pk),
                        provider=MockEmbeddingProvider(model_name='new-worker-model'),
                    )
                self.assertEqual(recovered.status, KnowledgeDocument.Status.COMPLETED)
                self.assertEqual(recovered.embedding_model, 'new-worker-model')
                return super().embed_texts(texts)

        # Old worker finishes embedding and attempts to commit; it must fail with 409 and NOT overwrite worker 2
        with self.assertRaises(KnowledgeProcessingError) as ctx:
            process_knowledge_document(
                doc,
                provider=OldWorkerSupersededProvider(model_name='old-worker-model'),
            )
        self.assertEqual(ctx.exception.status_code, 409)

        final_doc = KnowledgeDocument.objects.get(pk=doc.pk)
        self.assertEqual(final_doc.status, KnowledgeDocument.Status.COMPLETED)
        self.assertEqual(final_doc.embedding_model, 'new-worker-model')
        self.assertIsNone(final_doc.processing_token)
        self.assertIsNone(final_doc.processing_started_at)
        self.assertTrue(
            all(m == 'new-worker-model' for m in final_doc.chunks.values_list('embedding_model', flat=True))
        )

    def test_concurrent_recovery_attempts_allow_only_one_winner(self):
        import uuid
        from datetime import timedelta
        from django.utils import timezone

        doc = KnowledgeDocument.objects.create(
            title='Concurrent Recovery Single Winner',
            file=_create_txt_upload('concurrent_recovery.txt'),
            original_filename='concurrent_recovery.txt',
            file_size=120,
            file_hash='b2' * 32,
            file_type=KnowledgeDocument.FileType.TXT,
            status=KnowledgeDocument.Status.PROCESSING,
            processing_token=uuid.uuid4(),
            processing_started_at=timezone.now() - timedelta(seconds=1200),
        )

        class RecoveryRaceProvider(MockEmbeddingProvider):
            def embed_texts(self_inner, texts):
                # Second recovery attempt arrives while first recovery attempt holds the fresh claim
                with override_settings(KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS=600):
                    with self.assertRaises(KnowledgeProcessingError) as ctx:
                        process_knowledge_document(
                            KnowledgeDocument.objects.get(pk=doc.pk),
                            provider=MockEmbeddingProvider(),
                        )
                self.assertEqual(ctx.exception.status_code, 409)
                return super().embed_texts(texts)

        with override_settings(KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS=600):
            winner = process_knowledge_document(doc, provider=RecoveryRaceProvider())
        self.assertEqual(winner.status, KnowledgeDocument.Status.COMPLETED)
        self.assertIsNone(winner.processing_token)
        self.assertIsNone(winner.processing_started_at)


class KnowledgeRetrievalTests(TestCase):
    def setUp(self):
        self.media_dir = tempfile.mkdtemp()
        self.override = override_settings(
            MEDIA_ROOT=self.media_dir,
            EMBEDDING_PROVIDER='mock',
            EMBEDDING_MODEL='mock-embedding-v1',
            EMBEDDING_DIMENSIONS=DEFAULT_VECTOR_DIMENSIONS,
        )
        self.override.enable()

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.media_dir, ignore_errors=True)

    def test_request_serializer_validation(self):
        from .serializers import KnowledgeRetrieveRequestSerializer

        completed_doc = KnowledgeDocument.objects.create(
            title='Completed Guide',
            category=KnowledgeDocument.Category.INTERVIEW_PREP,
            file=_create_txt_upload('completed.txt'),
            original_filename='completed.txt',
            file_size=120,
            file_hash='c1' * 32,
            file_type=KnowledgeDocument.FileType.TXT,
            status=KnowledgeDocument.Status.COMPLETED,
        )
        failed_doc = KnowledgeDocument.objects.create(
            title='Failed Guide',
            file=_create_txt_upload('failed.txt'),
            original_filename='failed.txt',
            file_size=120,
            file_hash='c2' * 32,
            file_type=KnowledgeDocument.FileType.TXT,
            status=KnowledgeDocument.Status.FAILED,
        )

        # Empty / whitespace / single-char / excessively long queries
        for bad_query in ('', '   ', 'a', 'x' * 1001):
            s = KnowledgeRetrieveRequestSerializer(data={'query': bad_query})
            self.assertFalse(s.is_valid())
            self.assertIn('query', s.errors)

        # Invalid top_k
        for bad_k in (0, -3, 21, 'abc'):
            s = KnowledgeRetrieveRequestSerializer(
                data={'query': 'Python backend skills', 'top_k': bad_k}
            )
            self.assertFalse(s.is_valid())
            self.assertIn('top_k', s.errors)

        # Invalid / non-completed document_id and invalid filters
        import uuid
        for bad_doc_id in ('not-a-uuid', str(uuid.uuid4()), str(failed_doc.id)):
            s = KnowledgeRetrieveRequestSerializer(
                data={'query': 'Python backend skills', 'document_id': bad_doc_id}
            )
            self.assertFalse(s.is_valid())
            self.assertIn('document_id', s.errors)

        bad_cat = KnowledgeRetrieveRequestSerializer(
            data={'query': 'Python backend skills', 'category': 'INVALID_CAT'}
        )
        self.assertFalse(bad_cat.is_valid())
        self.assertIn('category', bad_cat.errors)

        bad_type = KnowledgeRetrieveRequestSerializer(
            data={'query': 'Python backend skills', 'file_type': 'EXE'}
        )
        self.assertFalse(bad_type.is_valid())
        self.assertIn('file_type', bad_type.errors)

        # Valid request with completed document_id and filters
        valid = KnowledgeRetrieveRequestSerializer(
            data={
                'query': '  Python backend skills  ',
                'top_k': 3,
                'document_id': str(completed_doc.id),
                'category': KnowledgeDocument.Category.INTERVIEW_PREP,
                'file_type': KnowledgeDocument.FileType.TXT,
            }
        )
        self.assertTrue(valid.is_valid(), valid.errors)
        self.assertEqual(valid.validated_data['query'], 'Python backend skills')
        self.assertEqual(valid.validated_data['top_k'], 3)

    def test_sqlite_backend_raises_unsupported_vector_backend_error(self):
        from .retrieval import UnsupportedVectorBackendError, retrieve_knowledge_chunks

        if connection.vendor == 'postgresql':
            self.skipTest('Test specifically verifies SQLite unsupported-backend guard.')

        with self.assertRaises(UnsupportedVectorBackendError) as ctx:
            retrieve_knowledge_chunks('Python backend developer skills', provider=MockEmbeddingProvider())
        self.assertEqual(ctx.exception.status_code, 501)

    def test_query_embedding_failure_timeout_and_invalid_vector_rejected(self):
        from .retrieval import RetrievalConfigurationError, retrieve_knowledge_chunks

        class FailingProvider(MockEmbeddingProvider):
            def embed_text(self, text):
                raise EmbeddingProviderError('Upstream timeout', status_code=504)

        class WrongDimProvider(MockEmbeddingProvider):
            def get_dimensions(self):
                return 512

        class NaNVectorProvider(MockEmbeddingProvider):
            def embed_text(self, text):
                return [float('nan')] * DEFAULT_VECTOR_DIMENSIONS

        with patch('knowledge_base.retrieval.connection') as mock_conn:
            mock_conn.vendor = 'postgresql'

            with self.assertRaises(EmbeddingProviderError) as timeout_ctx:
                retrieve_knowledge_chunks('Python APIs', provider=FailingProvider())
            self.assertEqual(timeout_ctx.exception.status_code, 504)

            with self.assertRaises(RetrievalConfigurationError) as dim_ctx:
                retrieve_knowledge_chunks('Python APIs', provider=WrongDimProvider())
            self.assertEqual(dim_ctx.exception.status_code, 500)

            with self.assertRaises(EmbeddingProviderError):
                retrieve_knowledge_chunks('Python APIs', provider=NaNVectorProvider())

    def test_direct_service_invalid_top_k_and_dimension_mismatch(self):
        from .retrieval import (
            MAX_TOP_K,
            RetrievalConfigurationError,
            RetrievalError,
            retrieve_knowledge_chunks,
        )

        class BadModelProvider(MockEmbeddingProvider):
            def get_model_name(self):
                return '   '

        with patch('knowledge_base.retrieval.connection') as mock_conn:
            mock_conn.vendor = 'postgresql'

            for bad_top_k in (True, False, 1.5, '5', 0, -1, MAX_TOP_K + 1):
                with self.assertRaises(RetrievalError) as ctx:
                    retrieve_knowledge_chunks(
                        'Python APIs',
                        top_k=bad_top_k,
                        provider=MockEmbeddingProvider(),
                    )
                self.assertEqual(ctx.exception.status_code, 400)

            with self.assertRaises(RetrievalConfigurationError) as model_ctx:
                retrieve_knowledge_chunks('Python APIs', provider=BadModelProvider())
            self.assertEqual(model_ctx.exception.status_code, 500)

    def test_retrieval_query_filters_model_compatibility_top_k_and_cosine_similarity_math(self):
        import uuid
        from types import SimpleNamespace
        from .retrieval import retrieve_knowledge_chunks

        doc_id = uuid.uuid4()
        chunk_high = SimpleNamespace(
            id=uuid.uuid4(),
            document_id=doc_id,
            document=SimpleNamespace(
                title='Backend Guide',
                category=KnowledgeDocument.Category.TECHNICAL_SKILLS,
                file_type=KnowledgeDocument.FileType.PDF,
            ),
            chunk_index=1,
            content='Django REST Framework and PostgreSQL indexing.',
            token_count=7,
            distance=0.12,
        )
        chunk_opposite = SimpleNamespace(
            id=uuid.uuid4(),
            document_id=doc_id,
            document=SimpleNamespace(
                title='Backend Guide',
                category=KnowledgeDocument.Category.TECHNICAL_SKILLS,
                file_type=KnowledgeDocument.FileType.PDF,
            ),
            chunk_index=2,
            content='Unrelated opposite direction vector.',
            token_count=5,
            distance=1.25,  # cosine similarity = -0.25 (must NOT be clamped as probability)
        )

        mock_qs = MagicMock()
        mock_qs.filter.return_value = mock_qs
        mock_qs.annotate.return_value = mock_qs
        mock_qs.order_by.return_value = [chunk_high, chunk_opposite]

        with patch('knowledge_base.retrieval.connection') as mock_conn, patch(
            'knowledge_base.retrieval.KnowledgeChunk.objects.select_related',
            return_value=mock_qs,
        ):
            mock_conn.vendor = 'postgresql'
            result = retrieve_knowledge_chunks(
                query='Django PostgreSQL',
                top_k=2,
                document_id=doc_id,
                category=KnowledgeDocument.Category.TECHNICAL_SKILLS,
                file_type=KnowledgeDocument.FileType.PDF,
                provider=MockEmbeddingProvider(model_name='mock-embedding-v1'),
            )

        # Verify strict COMPLETED status + model/dimension compatibility filters
        mock_qs.filter.assert_any_call(
            document__status=KnowledgeDocument.Status.COMPLETED,
            embedding_model='mock-embedding-v1',
            embedding_dimensions=DEFAULT_VECTOR_DIMENSIONS,
        )
        mock_qs.filter.assert_any_call(document_id=doc_id)
        mock_qs.filter.assert_any_call(document__category=KnowledgeDocument.Category.TECHNICAL_SKILLS)
        mock_qs.filter.assert_any_call(document__file_type=KnowledgeDocument.FileType.PDF)
        mock_qs.order_by.assert_called_once_with('distance', 'chunk_index')

        self.assertEqual(result['total_results'], 2)
        self.assertEqual(result['results'][0]['similarity'], 0.88)
        self.assertEqual(result['results'][1]['similarity'], -0.25)

    def test_empty_results_handled_cleanly(self):
        from .retrieval import retrieve_knowledge_chunks

        mock_qs = MagicMock()
        mock_qs.filter.return_value = mock_qs
        mock_qs.annotate.return_value = mock_qs
        mock_qs.order_by.return_value = []

        with patch('knowledge_base.retrieval.connection') as mock_conn, patch(
            'knowledge_base.retrieval.KnowledgeChunk.objects.select_related',
            return_value=mock_qs,
        ):
            mock_conn.vendor = 'postgresql'
            result = retrieve_knowledge_chunks(
                query='Quantum underwater basket weaving',
                top_k=5,
                provider=MockEmbeddingProvider(),
            )

        self.assertEqual(result['results'], [])
        self.assertEqual(result['total_results'], 0)


class KnowledgeRetrievalAPITests(APITestCase):
    def setUp(self):
        self.retrieve_url = '/api/knowledge-base/retrieve/'
        self.regular_user = User.objects.create_user(
            email='searcher@example.com',
            password='StrongPassword123!',
            first_name='Search',
            last_name='User',
            is_staff=False,
        )

    def test_unauthenticated_rejected_and_authenticated_user_allowed(self):
        res_anon = self.client.post(
            self.retrieve_url,
            {'query': 'Python backend skills'},
            format='json',
        )
        self.assertEqual(res_anon.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.regular_user)
        if connection.vendor != 'postgresql':
            # On SQLite, authenticated user passes auth/validation and receives explicit 501
            res_sqlite = self.client.post(
                self.retrieve_url,
                {'query': 'Python backend skills'},
                format='json',
            )
            self.assertEqual(res_sqlite.status_code, status.HTTP_501_NOT_IMPLEMENTED)
            self.assertIn('pgvector', res_sqlite.data['detail'].lower())

    def test_api_validation_provider_error_and_safe_response_shape(self):
        import uuid

        self.client.force_authenticate(user=self.regular_user)

        # Invalid payload -> 400
        res_bad = self.client.post(
            self.retrieve_url,
            {'query': ' ', 'top_k': 50},
            format='json',
        )
        self.assertEqual(res_bad.status_code, status.HTTP_400_BAD_REQUEST)

        # Provider failure -> 502/504 (distinct from 501 and 200 empty)
        with patch(
            'knowledge_base.views.retrieve_knowledge_chunks',
            side_effect=EmbeddingProviderError('Provider timeout', status_code=504),
        ):
            res_err = self.client.post(
                self.retrieve_url,
                {'query': 'Python backend skills'},
                format='json',
            )
            self.assertEqual(res_err.status_code, status.HTTP_504_GATEWAY_TIMEOUT)

        # Successful retrieval -> 200 with no internal fields or embedding vectors
        sample_payload = {
            'query': 'Python backend skills',
            'results': [
                {
                    'chunk_id': uuid.uuid4(),
                    'document_id': uuid.uuid4(),
                    'document_title': 'Python Guide',
                    'document_category': 'TECHNICAL_SKILLS',
                    'file_type': 'TXT',
                    'chunk_index': 0,
                    'content': 'Python, Django, DRF, PostgreSQL.',
                    'token_count': 6,
                    'similarity': 0.91,
                }
            ],
            'total_results': 1,
        }
        with patch('knowledge_base.views.retrieve_knowledge_chunks', return_value=sample_payload):
            res_ok = self.client.post(
                self.retrieve_url,
                {'query': 'Python backend skills', 'top_k': 5},
                format='json',
            )
        self.assertEqual(res_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(res_ok.data['total_results'], 1)
        item = res_ok.data['results'][0]
        self.assertNotIn('embedding', item)
        self.assertNotIn('file', item)
        self.assertNotIn('processing_token', item)


@unittest.skipUnless(
    connection.vendor == 'postgresql',
    'PostgreSQL + pgvector integration tests require DB_ENGINE=postgresql.',
)
class KnowledgeBasePgVectorIntegrationTests(TestCase):
    """Verifies real PostgreSQL pgvector extension, VectorField storage, and CosineDistance queries."""

    def test_pgvector_extension_and_cosine_distance_query(self):
        from pgvector.django import CosineDistance

        with connection.cursor() as cursor:
            cursor.execute("SELECT extname FROM pg_extension WHERE extname = 'vector';")
            row = cursor.fetchone()
        self.assertIsNotNone(row)
        self.assertEqual(row[0], 'vector')

        doc = KnowledgeDocument.objects.create(
            title='PGVector Integration Doc',
            file=_create_txt_upload('pgv.txt'),
            original_filename='pgv.txt',
            file_size=100,
            file_hash='1' * 64,
            file_type=KnowledgeDocument.FileType.TXT,
        )
        process_knowledge_document(doc, provider=MockEmbeddingProvider())
        query_vec = MockEmbeddingProvider().embed_text('Python backend engineering')
        nearest = (
            KnowledgeChunk.objects.filter(document=doc)
            .annotate(distance=CosineDistance('embedding', query_vec))
            .order_by('distance')
            .first()
        )
        self.assertIsNotNone(nearest)
        self.assertIsNotNone(nearest.distance)

    def test_pgvector_retrieve_knowledge_chunks_ordering_and_exclusions(self):
        from .retrieval import retrieve_knowledge_chunks

        provider = MockEmbeddingProvider()
        completed_doc = KnowledgeDocument.objects.create(
            title='PostgreSQL Career Guide',
            category=KnowledgeDocument.Category.TECHNICAL_SKILLS,
            file=_create_txt_upload(
                'pg_career.txt',
                'Python backend developers build REST APIs with Django and PostgreSQL.',
            ),
            original_filename='pg_career.txt',
            file_size=120,
            file_hash='d1' * 32,
            file_type=KnowledgeDocument.FileType.TXT,
        )
        process_knowledge_document(completed_doc, provider=provider)

        failed_doc = KnowledgeDocument.objects.create(
            title='Failed Excluded Doc',
            file=_create_txt_upload('pg_failed.txt'),
            original_filename='pg_failed.txt',
            file_size=100,
            file_hash='d2' * 32,
            file_type=KnowledgeDocument.FileType.TXT,
            status=KnowledgeDocument.Status.FAILED,
        )
        KnowledgeChunk.objects.create(
            document=failed_doc,
            chunk_index=0,
            content='Should never be returned because document failed.',
            content_hash='d3' * 32,
            token_count=8,
            embedding_model=provider.get_model_name(),
            embedding_dimensions=provider.get_dimensions(),
            embedding=provider.embed_text('Python backend developers'),
        )

        res = retrieve_knowledge_chunks(
            query='Python backend developers',
            top_k=5,
            provider=provider,
        )
        self.assertEqual(res['total_results'], 1)
        self.assertEqual(str(res['results'][0]['document_id']), str(completed_doc.id))
