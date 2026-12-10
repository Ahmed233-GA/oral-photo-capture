# Guided Oral Photo Capture Module

A standalone-testable, merge-ready full-stack module for guided patient mouth/dental photo capture built with **FastAPI + PostgreSQL + Alembic + Next.js (App Router, TypeScript, Tailwind CSS) + Docker Compose**.

---

## Architecture Overview

```text
oral-photo-capture/
├── backend/                     # FastAPI REST API + SQLAlchemy 2.0 + Alembic + Pytest
│   ├── app/
│   │   ├── main.py              # App factory, lifespan, CORS, /healthz, /readyz
│   │   ├── config.py            # pydantic-settings strict env loader
│   │   ├── database.py          # SQLAlchemy 2.0 engine + get_db dependency
│   │   ├── models.py            # users, photo_sessions, oral_photos (UTC timestamptz)
│   │   ├── schemas.py           # Pydantic v2 Create / Read / Token schemas
│   │   ├── security.py          # Argon2id password hashing (pwdlib)
│   │   ├── oauth2.py            # PyJWT + isolated get_current_user swap point
│   │   ├── poses.py             # Single server-side 5-pose registry
│   │   ├── storage.py           # StorageBackend Protocol + LocalDiskStorage + Pillow validator
│   │   └── routers/             # auth.py, poses.py, sessions.py, photos.py (/api/v1)
│   ├── alembic/                 # Versioned PostgreSQL migrations (0001_initial_schema.py)
│   ├── tests/                   # Pytest integration suite against real PostgreSQL
│   └── Dockerfile               # Multi-stage python:3.12-slim (non-root appuser)
├── frontend/                    # Next.js 15 App Router + TypeScript + Tailwind CSS
│   ├── public/guides/           # 5 clinical SVG placeholder mouth reference guides
│   ├── src/app/capture/page.tsx # Single entry route rendering OralCapturePage
│   ├── src/features/oral-capture/
│   │   ├── config/mouthPoses.ts # Single config source for all mouth angles & guide images
│   │   ├── lib/apiClient.ts     # Typed API client + pluggable bearer token provider
│   │   ├── components/          # AuthGateCard, PoseReferenceCard, CameraCapturePanel, SessionReviewGrid
│   │   └── OralCapturePage.tsx  # Responsive guided capture workspace
│   └── Dockerfile               # Multi-stage node:22.14.0-alpine standalone (non-root nextjs)
├── e2e/                         # Headless Chromium Playwright E2E suite (fake camera + upload)
├── docs/
│   ├── course-blueprint.md      # Mapping from the 3 assigned freeCodeCamp courses
│   ├── merge-guide.md           # Drop-in integration checklist for the team lead
│   ├── study-cheat-sheet.md     # Quick Q&A study sheet tying concepts to files
│   └── verification/            # Real headless Playwright screenshots & E2E report
├── compose.yaml                 # One-command Postgres + FastAPI + Next.js stack
└── .env.example                 # Safe environment template
```

---

## One-Command Quick Start

1. Create `.env` from the template (already generated for local runs):
   ```bash
   cp .env.example .env
   ```
2. Build and start the full stack:
   ```bash
   docker compose up --build -d
   ```
3. Open in your browser:
   - **Guided Capture Page:** `http://127.0.0.1:3000/capture`
   - **FastAPI Swagger Docs:** `http://127.0.0.1:8000/docs`
   - **API Readiness Check:** `http://127.0.0.1:8000/readyz`

To stop the stack without losing PostgreSQL data or uploaded images:
```bash
docker compose down
```

---

## Verification & Test Commands

### Backend (`ruff` + `alembic check` + `pytest` against real PostgreSQL)
```bash
docker build --pull=false --target dev -t oral-backend-dev:local ./backend
docker run --rm oral-backend-dev:local ruff check app alembic tests
# Run against a real postgres:16.6-alpine container:
# alembic upgrade head && alembic check && pytest
```

### Frontend (`lint` + `tsc` + `next build`)
```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

### Full-Stack Headless E2E (Playwright with Fake Webcam + File Upload + IDOR Check)
```bash
cd e2e
npm run verify
```

### Continuous Integration (GitHub Actions)
- [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs `ruff`, `alembic upgrade head && alembic check`, and `pytest` against a `postgres:16.6-alpine` service container, plus frontend `lint`, `tsc --noEmit`, and `next build` on every push and pull request.

---

## Handoff Documentation
- **Interactive Architecture Diagram:** [docs/architecture-diagram.html](docs/architecture-diagram.html) (standalone HTML with dark/light toggle, guided views, and SVG/PNG export)
- **Team Lead Integration Guide:** [docs/merge-guide.md](docs/merge-guide.md)
- **Assigned Courses Blueprint:** [docs/course-blueprint.md](docs/course-blueprint.md)
- **Developer Study Cheat Sheet:** [docs/study-cheat-sheet.md](docs/study-cheat-sheet.md)
- **Verification Evidence:** [docs/verification/e2e-results.json](docs/verification/e2e-results.json)
