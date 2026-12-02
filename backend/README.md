# CareerMind AI – Backend

Django + Django REST Framework backend for CareerMind AI.

## Setup & Migrations

Activate the virtual environment and run migrations from `backend/`:

```bash
.\venv\Scripts\python.exe manage.py check
.\venv\Scripts\python.exe manage.py makemigrations
.\venv\Scripts\python.exe manage.py migrate
```

## Running Tests

Run the full backend test suite (including `accounts` and `resumes` tests):

```bash
.\venv\Scripts\python.exe manage.py test -v 2
```

## Phase 3: Resume Management

### `Resume` Model (`resumes/models.py`)

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `UUIDField` (PK) | Unique resume identifier |
| `user` | `ForeignKey` (`accounts.User`) | Owning user (`CASCADE` delete) |
| `title` | `CharField(255)` | User-friendly resume title |
| `file` | `FileField` | Stored under `media/resumes/<user_id>/<uuid>.<ext>` |
| `original_filename` | `CharField(255)` | Sanitized original uploaded filename |
| `file_type` | `CharField(10)` | `PDF` or `DOCX` |
| `file_size` | `PositiveBigIntegerField` | File size in bytes |
| `created_at` | `DateTimeField` | Upload timestamp |
| `updated_at` | `DateTimeField` | Last modification timestamp |

### Supported Formats & Size Limit

- **Allowed formats:** `.pdf` (validated via `%PDF-` signature + MIME) and `.docx` (validated via `PK\x03\x04` ZIP header + `[Content_Types].xml` + `word/` OOXML structure).
- **Maximum size:** `5 MB` (`RESUME_MAX_FILE_SIZE = 5 * 1024 * 1024` in `config/settings.py`).

### Local Media Storage

- `MEDIA_ROOT` is configured at `backend/media/`.
- Uploaded files are stored under `media/resumes/<user_id>/<uuid>.<ext>` using UUID filenames to prevent collisions and path traversal.
- `MEDIA_URL` is **not** exposed as an unrestricted public static route; downloads are served only through the authenticated ownership-checked download endpoint.

### API Endpoints (All Require `Authorization: Bearer <access>`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/resumes/` | List current user's resumes (paginated) |
| `POST` | `/api/resumes/` | Upload a resume (`multipart/form-data`: `title`, `file`) |
| `GET` | `/api/resumes/<uuid>/` | Retrieve resume details |
| `PATCH` | `/api/resumes/<uuid>/` | Update resume metadata (`title` only) |
| `PUT` / `PATCH` | `/api/resumes/<uuid>/file/` | Replace resume file (`multipart/form-data`: `file`) |
| `DELETE` | `/api/resumes/<uuid>/` | Delete resume record and stored file |
| `GET` | `/api/resumes/<uuid>/download/` | Download resume file after ownership check |

#### Upload Request Example (`POST /api/resumes/`)

`Content-Type: multipart/form-data`
- `title`: `"Python Developer Resume"`
- `file`: `<resume.pdf>`

#### Response Example (`201 Created` / `200 OK`)

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "title": "Python Developer Resume",
  "original_filename": "resume.pdf",
  "file_type": "PDF",
  "file_size": 245000,
  "created_at": "2026-12-02T12:00:00Z",
  "updated_at": "2026-12-02T12:00:00Z",
  "download_url": "/api/resumes/550e8400-e29b-41d4-a716-446655440000/download/"
}
```

### Known Limitations

- Local filesystem storage (`media/`) is used for development; cloud object storage (e.g., S3) is deferred to deployment phases.
- `django-cors-headers` is not configured in `config/settings.py`; use the Vite dev proxy (`VITE_API_BASE_URL=/api`) during local frontend development.

---

## Phase 4: Job Management

### `Job` Model (`jobs/models.py`)

- `id`: `UUIDField` primary key
- `user`: `ForeignKey` (`accounts.User`, `CASCADE` delete)
- `title`, `company_name`: `CharField(255)` (required, non-blank)
- `description`: `TextField` (30–30,000 chars)
- `location`, `experience_level`, `salary_range`: optional metadata
- `employment_type`: `FULL_TIME`, `PART_TIME`, `CONTRACT`, `INTERNSHIP`, `FREELANCE`
- `work_mode`: `ONSITE`, `REMOTE`, `HYBRID`
- `skills`: `JSONField` list of skill strings (max 50 items)
- `source_url`: optional `http`/`https` `URLField`
- `status`: `SAVED`, `APPLIED`, `INTERVIEWING`, `OFFER`, `REJECTED`, `ARCHIVED`
- `created_at`, `updated_at`: timestamps

### Job API Endpoints (All Require `Authorization: Bearer <access>`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/jobs/` | List/search/filter/paginate user jobs (`description_preview`) |
| `POST` | `/api/jobs/` | Create a new job (`201 Created`, returns full `description`) |
| `GET` | `/api/jobs/<uuid>/` | Retrieve job details with full `description` |
| `PATCH` | `/api/jobs/<uuid>/` | Update job fields |
| `DELETE` | `/api/jobs/<uuid>/` | Delete job (`204 No Content`) |

---

## Phase 5: AI Resume Analysis

### Local Environment Setup

Copy `backend/.env.example` to `backend/.env` and set your local provider credentials (never commit `backend/.env`):

```env
LLM_PROVIDER=groq
LLM_API_KEY=your_local_groq_api_key
LLM_MODEL=llama-3.3-70b-versatile
```

### Analysis Endpoints (All Require `Authorization: Bearer <access>`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/analyses/` | Run synchronous resume-versus-job analysis (throttled: `10/hour`) |
| `GET` | `/api/analyses/` | List paginated analysis history |
| `GET` | `/api/analyses/<uuid>/` | Retrieve full analysis report & snapshots |
| `GET` | `/api/analyses/<uuid>/status/` | Check analysis status |
| `POST` | `/api/analyses/<uuid>/retry/` | Retry a `FAILED` analysis (if original Resume & Job still exist) |

### Synchronous Latency & Timeout Notes

- `POST /api/analyses/` runs 3 sequential LLM stages (`extract_resume_profile`, `extract_job_requirements`, `generate_feedback`).
- Each stage allows up to 3 attempts (`LLM_TIMEOUT_SECONDS = 25s` + `0.5s` / `1.0s` exponential backoff = `76.5s` max per stage, `229.5s` worst-case total).
- Reverse proxies or WSGI servers with 30s–60s request timeouts may time out under severe upstream LLM degradation; async background workers (e.g., Celery/Redis) are deferred to a future scaling phase.

---

## Phase 6 – RAG Knowledge Base + PostgreSQL pgvector

### Architecture
The `knowledge_base` app stores shared career reference material (`KnowledgeDocument` and `KnowledgeChunk`) isolated from personal user resumes, jobs, and analyses:
- `models.py`: `KnowledgeDocument` (UUID, category, SHA-256 `file_hash`, status lifecycle, `created_by` with `SET_NULL`) and `KnowledgeChunk` (UUID, `CASCADE` FK, unique `(document, chunk_index)`, `embedding_model`, `embedding_dimensions`, `pgvector.django.VectorField(dimensions=1536)`).
- `permissions.py`: `IsKnowledgeAdmin` restricts management endpoints to authenticated active administrators (`is_staff` / `is_superuser`).
- `extractors.py`: Validates extension, size (`KNOWLEDGE_MAX_FILE_SIZE`, default 10 MB), MIME type, Windows/POSIX filename sanitization, DOCX ZIP entry/uncompressed-size limits, PDF page limits, and binary/text signatures for PDF (`pypdf`), DOCX (`python-docx`), and TXT; rejects empty, corrupted, encrypted, and scanned/image-only PDFs (OCR is out of scope).
- `chunking.py`: Paragraph-preserving, word-boundary text chunker with configurable token size (`KNOWLEDGE_CHUNK_SIZE=300`) and overlap (`KNOWLEDGE_CHUNK_OVERLAP=50`) using a deterministic regex word/punctuation token estimator.
- `embeddings.py`: Provider-independent `EmbeddingProvider` interface with `OpenAIEmbeddingProvider` (`text-embedding-3-small`, 1536 dimensions, batching, timeout/429/5xx retries, strict index & dimension validation) and `MockEmbeddingProvider` (default when `EMBEDDING_PROVIDER` is unset) for offline testing.
- `services.py`: Synchronous, transaction-safe ingestion (`process_knowledge_document`) with atomic `processing_token` + `processing_started_at` claim ownership, conservative stale-claim recovery (`KNOWLEDGE_PROCESSING_TIMEOUT_SECONDS`, default `900`), duplicate `file_hash` detection + `IntegrityError` race cleanup, atomic chunk swap on reprocessing (preserving prior chunks if DB replacement fails), safe `FAILED` error capture, and post-commit storage cleanup on deletion (`delete_knowledge_document`).
- `views.py`: `APIView`-only endpoints under `/api/knowledge-base/documents/` (`GET/POST /`, `GET/DELETE /<uuid>/`, `GET /<uuid>/chunks/` paginated chunk preview, `GET /<uuid>/status/`, `POST /<uuid>/reprocess/`). Detail responses bound inline chunk previews to 20 chunks (`chunks_truncated` flag).

### Environment Configuration (`.env`)
- `manage.py`, `config/wsgi.py`, `config/asgi.py`, and `config/settings.py` automatically load `backend/.env` using `python-dotenv` with `override=False` (hosting environment variables always take precedence).
- `DJANGO_SECRET_KEY` is read from the environment; a fallback key is used only when `DJANGO_DEBUG=True`. Production (`DJANGO_DEBUG=False`) raises `ImproperlyConfigured` if `DJANGO_SECRET_KEY` is missing.
- `EMBEDDING_PROVIDER` defaults to `mock` when unconfigured so an absent `.env` never triggers paid API requests. Set `EMBEDDING_PROVIDER=openai` and `EMBEDDING_API_KEY` locally in `backend/.env` for OpenAI embeddings.

### Database & pgvector Setup
PostgreSQL + `pgvector` is the production/RAG target. `knowledge_base/migrations/0001_initial.py` runs `pgvector.django.VectorExtension()` (`CREATE EXTENSION IF NOT EXISTS vector;`) before creating `KnowledgeChunk`.
1. Install PostgreSQL and the `pgvector` extension for your PostgreSQL major version.
2. Create a database (e.g., `careermind`) and configure `DB_ENGINE=postgresql`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_PORT` in `backend/.env`.
3. Configure `EMBEDDING_PROVIDER=openai`, `EMBEDDING_API_KEY`, `EMBEDDING_MODEL=text-embedding-3-small`, and `EMBEDDING_DIMENSIONS=1536` in `backend/.env`.
4. Run migrations: `.\venv\Scripts\python.exe manage.py migrate`.

> **Development Fallback Note:** When `DB_ENGINE=sqlite` (default fallback), `manage.py check`, migrations, and unit/API tests with `MockEmbeddingProvider` run without PostgreSQL, while `VectorExtension()` is skipped and native vector similarity queries (`CosineDistance`, `HnswIndex`) are unavailable.

### Testing
- Run full backend suite (SQLite fallback + `MockEmbeddingProvider`):
  `.\venv\Scripts\python.exe manage.py test -v 2`
- Run PostgreSQL + `pgvector` integration tests (with `DB_ENGINE=postgresql` configured in `backend/.env`):
  `.\venv\Scripts\python.exe manage.py test knowledge_base.tests.KnowledgeBasePgVectorIntegrationTests -v 2`

### Scope & Limitations
- Phase 6 covers knowledge ingestion and vector storage only. Semantic search, retrieval/ranking, and the RAG chatbot are deferred to Phase 7 and Phase 8.
- Document ingestion runs synchronously inside the upload/reprocess request; large documents or slow embedding API responses may hit reverse-proxy request timeouts until async workers are introduced.

---

## Phase 7 – Semantic Search & Retrieval

### Retrieval Architecture
- `knowledge_base/retrieval.py`: `retrieve_knowledge_chunks` validates `query` and `top_k` (`1..20`, default `5`), checks `connection.vendor == 'postgresql'`, embeds the query through `get_embedding_provider()`, enforces `embedding_model` + `embedding_dimensions` compatibility, filters to `KnowledgeDocument.Status.COMPLETED` (with optional `document_id`, `category`, and `file_type`), and ranks chunks using `pgvector.django.CosineDistance('embedding', query_vector)`.
- **Similarity Score:** Returns cosine similarity (`1.0 - cosine_distance`, in `[-1.0, 1.0]`), not a relevance probability percentage.
- **SQLite Fallback Behavior:** Attempting retrieval on SQLite raises `UnsupportedVectorBackendError` (`HTTP 501 Not Implemented`) rather than faking vector similarity or returning silent empty results.

### Endpoint
- `POST /api/knowledge-base/retrieve/` (authenticated users via JWT; shared `COMPLETED` career knowledge only)
- Request: `{ "query": "What skills are required for a Python backend developer?", "top_k": 5, "category": "TECHNICAL_SKILLS" }`
- Response (`200 OK`): `{ "query": "...", "results": [{ "chunk_id": "...", "document_id": "...", "document_title": "...", "document_category": "...", "file_type": "...", "chunk_index": 0, "content": "...", "token_count": 42, "similarity": 0.8742 }], "total_results": 1 }`

### Scope
- Phase 7 covers semantic retrieval only; RAG prompt construction and the AI career chatbot belong to Phase 8.
