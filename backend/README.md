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
