# CareerMind AI – Frontend

React + Vite + Tailwind CSS frontend for CareerMind AI (Phase 2: Authentication, Phase 3: Resume Management & Phase 4: Job Management).

## Tech Stack

- **Framework:** React 19 + Vite 8 (JavaScript)
- **Routing:** React Router DOM v7
- **HTTP Client:** Axios (with centralized JWT interceptor and refresh queue)
- **Styling:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Icons:** Lucide React
- **Linting:** ESLint

## Prerequisites

- Node.js 20+ and npm
- Running CareerMind AI Django backend (`backend/` on `http://127.0.0.1:8000`)

## Installation

```bash
cd frontend
npm install
```

## Environment Setup

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Default `.env.example` configuration:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api
```

### Backend Connection & CORS Note

The Django backend routes authentication under `/api/auth/` (`http://127.0.0.1:8000/api/auth/...`).

> **Important:** The current Phase 2 Django backend (`backend/config/settings.py`) does not include `django-cors-headers`.
> - If you run the frontend dev server on `http://localhost:5173` and point `VITE_API_BASE_URL` directly to `http://127.0.0.1:8000/api`, the browser will block cross-origin requests unless CORS is enabled on the backend.
> - For local development without modifying the backend, set `VITE_API_BASE_URL=/api` in `frontend/.env` to use the built-in Vite dev proxy configured in `vite.config.js` (proxies `/api/*` to `http://127.0.0.1:8000`).

## Development Server

```bash
npm run dev
```

## Linting, Testing & Production Build

Run Vitest component tests:

```bash
npm test
```

Run ESLint:

```bash
npm run lint
```

Build for production:

```bash
npm run build
```

Preview the production build:

```bash
npm run preview
```

## Authentication Architecture

- **Token Storage:** `access` and `refresh` JWT tokens are stored in `window.sessionStorage` via `src/utils/tokenStorage.js`.
- **Axios Client & Refresh Flow (`src/services/api.js`):**
  - Attaches `Authorization: Bearer <access>` to protected requests.
  - Intercepts `401 Unauthorized` responses on protected endpoints and exchanges the stored `refresh` token at `POST /api/auth/token/refresh/`.
  - Uses a single-flight refresh lock and subscriber queue so concurrent `401` responses trigger only one refresh request.
  - Saves rotated `access` and `refresh` tokens returned by SimpleJWT (`ROTATE_REFRESH_TOKENS=True`, `BLACKLIST_AFTER_ROTATION=True`).
  - Clears `sessionStorage` and triggers logout cleanup if token refresh fails.
- **Session State (`src/context/AuthContext.jsx`):**
  - Bootstraps authenticated user state from `GET /api/auth/profile/` when tokens are present on load.
  - Exposes `login`, `register`, `logout`, `fetchProfile`, `updateProfile`, `user`, `isAuthenticated`, and `isLoading`.
- **Route Guards (`src/routes/ProtectedRoute.jsx`, `src/routes/PublicRoute.jsx`):**
  - Unauthenticated users visiting `/dashboard` or `/profile` are redirected to `/login` with return path preserved.
  - Authenticated users visiting `/login` or `/register` are redirected to `/dashboard` (or intended destination).

## API Endpoints Used

| Action | Method | Endpoint | Auth |
| :--- | :--- | :--- | :--- |
| Register user | `POST` | `/api/auth/register/` | Public |
| Login & obtain JWT pair | `POST` | `/api/auth/login/` | Public |
| Refresh & rotate JWT pair | `POST` | `/api/auth/token/refresh/` | Public |
| Logout & blacklist refresh token | `POST` | `/api/auth/logout/` | Bearer JWT |
| Retrieve current profile | `GET` | `/api/auth/profile/` | Bearer JWT |
| Update `first_name` / `last_name` | `PATCH` | `/api/auth/profile/` | Bearer JWT |
| List user resumes (paginated) | `GET` | `/api/resumes/` | Bearer JWT |
| Upload resume (`multipart/form-data`) | `POST` | `/api/resumes/` | Bearer JWT |
| Retrieve resume details | `GET` | `/api/resumes/<id>/` | Bearer JWT |
| Update resume title | `PATCH` | `/api/resumes/<id>/` | Bearer JWT |
| Replace resume file (`multipart/form-data`) | `PUT` | `/api/resumes/<id>/file/` | Bearer JWT |
| Delete resume | `DELETE` | `/api/resumes/<id>/` | Bearer JWT |
| Download resume (`blob`) | `GET` | `/api/resumes/<id>/download/` | Bearer JWT |
| List/search/filter jobs | `GET` | `/api/jobs/` | Bearer JWT |
| Create job | `POST` | `/api/jobs/` | Bearer JWT |
| Retrieve job details | `GET` | `/api/jobs/<id>/` | Bearer JWT |
| Update job | `PATCH` | `/api/jobs/<id>/` | Bearer JWT |
| Delete job | `DELETE` | `/api/jobs/<id>/` | Bearer JWT |
| Run AI resume analysis | `POST` | `/api/analyses/` | Bearer JWT |
| List analysis history | `GET` | `/api/analyses/` | Bearer JWT |
| Retrieve analysis report | `GET` | `/api/analyses/<id>/` | Bearer JWT |
| Check analysis status | `GET` | `/api/analyses/<id>/status/` | Bearer JWT |
| Retry failed analysis | `POST` | `/api/analyses/<id>/retry/` | Bearer JWT |
