# Guided Oral Photo Capture

A standalone, drop-in dental photo capture module built with **Next.js 15**, **FastAPI**, **PostgreSQL 16**, **Alembic**, and **Docker Compose**. Patients match 5 guided mouth angles using a live camera or file picker, and photos are validated, EXIF-stripped, and stored privately under their account.

[![CI](https://github.com/ahmedatia-cyber/oral-photo-capture/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmedatia-cyber/oral-photo-capture/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)
![Next.js 15](https://img.shields.io/badge/Next.js-15.5-000000?logo=nextdotjs&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16.6-4169E1?logo=postgresql&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

[Quick Start](#quick-start) · [Screenshots](#visual-walkthrough) · [Architecture](#architecture) · [Merge Into Your App](#drop-in-merge-points) · [API & Security](#security-and-verification)

---

![Guided oral photo capture workspace showing the Front Bite reference diagram beside the live camera feed with dashed mouth alignment overlay and 5-step angle progress](./docs/images/hero-capture.png)

## Why This Exists

Collecting clear dental photos from patients usually breaks in two places: patients send inconsistent angles from different phones, and quick prototypes drop medical images into public static folders.

This module isolates the full capture workflow into one Next.js feature folder and a small FastAPI API backed by PostgreSQL. You can test the entire stack locally in two commands, then copy the frontend feature, API routers, and Alembic migration into a larger clinic app without rewriting the UI or auth layer.

## Key Features

- **Config-driven mouth angles:** Five default dental poses (`front_bite`, `upper_arch`, `lower_arch`, `left_buccal`, `right_buccal`) live in one frontend file and one backend registry, backed by replaceable SVG reference diagrams.
- **Live camera and upload fallback:** Uses `getUserMedia` with mirror toggle, front/rear camera switching, alignment overlays, and a file picker fallback when camera permissions are blocked.
- **Client-side photo checks and resizing:** Runs a lightweight canvas brightness and sharpness check before upload, downscales large smartphone photos (`>2048px` or `>2 MB`), and keeps the preview on screen if an upload fails so patients can retry.
- **EXIF orientation fix and metadata removal:** Server-side Pillow validation verifies magic bytes (JPEG, PNG, WebP only), rotates phone photos upright (`exif_transpose`), strips GPS and device EXIF tags, and saves files under UUIDv4 names outside open database transactions.
- **Private owner-only photo access:** Photos stream through `GET /api/v1/photos/{photo_id}/file` with `Cache-Control: private, no-store`, strict owner checks (`403` for other users), Argon2id password hashing, JWT claim checks (`iss`, `aud`, `exp`, `type`), and `slowapi` rate limits.
- **Race-safe retakes:** Retaking a pose locks the parent session row and runs PostgreSQL `ON CONFLICT DO UPDATE` on `(session_id, pose_key)`, then deletes the old file after commit so zero duplicate rows or orphan files remain.

## Quick Start

Requires Docker Desktop (or Docker Engine with Compose v2).

```bash
cp .env.example .env
docker compose up --build -d
```

Once all three containers report healthy:

- **Guided Capture UI:** `http://127.0.0.1:3000/capture`
- **FastAPI Swagger Docs:** `http://127.0.0.1:8000/docs`
- **API Readiness Check:** `http://127.0.0.1:8000/readyz`

To stop the stack while keeping your PostgreSQL data and uploaded photos:

```bash
docker compose down
```

## Visual Walkthrough

| Submitted 5-Angle Session Review | Mobile Layout (`390×844`) |
| :---: | :---: |
| ![Review grid showing all five captured oral angles loaded from PostgreSQL with Session Submitted badge](./docs/images/review-submitted.png) | ![Mobile viewport of the guided oral photo capture screen showing the 5-step progress grid and Front Bite reference guide](./docs/images/mobile-capture.png) |

<details>
<summary><strong>View FastAPI OpenAPI / Swagger Endpoints Screenshot</strong></summary>
<br />

![FastAPI Swagger UI listing Health, Authentication, Poses, Photo Sessions, and Oral Photos endpoints](./docs/images/swagger-api.png)

</details>

## Architecture

![Architecture diagram of the Oral Photo Capture Docker Compose stack showing Patient Browser, Next.js Frontend, Pose Config, Auth and JWT boundary, FastAPI API, Pillow Image Sanitizer, PostgreSQL 16, and Upload Volume](./docs/images/architecture-overview.png)

*(Open [`docs/architecture-diagram.html`](./docs/architecture-diagram.html) locally in a browser for the interactive version with dark/light mode and guided views.)*

| Layer | Path | Responsibility |
| --- | --- | --- |
| **Frontend** | `frontend/src/features/oral-capture/` | Self-contained Next.js 15 App Router UI (`/capture`), consent check, camera + upload panel, blur/light check, authenticated blob previews |
| **Backend** | `backend/app/` | FastAPI `/api/v1` routers (`auth`, `poses`, `sessions`, `photos`), Pillow EXIF sanitization, `run_in_threadpool` upload offloading, `slowapi` rate limiting |
| **Database** | `backend/alembic/` | PostgreSQL 16 schema (`users`, `photo_sessions`, `oral_photos`) with UTC `timestamptz`, indexed FKs, `CHECK`, and `UNIQUE(session_id, pose_key)` |
| **DevOps & CI** | `compose.yaml`, `.github/workflows/ci.yml` | Pinned non-root containers (`python:3.12-slim`, `node:22.14.0-alpine`, `postgres:16.6-alpine`), healthchecks, named volumes, GitHub Actions CI |

## Drop-In Merge Points

To merge this module into an existing clinic project, follow [`docs/merge-guide.md`](./docs/merge-guide.md). Only four files need to be adapted:

| Integration Point | File(s) | What to Swap |
| --- | --- | --- |
| **Clinic reference photos & angles** | `frontend/src/features/oral-capture/config/mouthPoses.ts` and `backend/app/poses.py` | Replace `/guides/*.svg` paths with your final clinic photos and update angle keys if needed |
| **Host app authentication** | `backend/app/oauth2.py` | Replace `get_current_user` with your existing auth dependency |
| **Frontend auth & proxy URL** | `<OralCapturePage />` props in `OralCapturePage.tsx` | Pass `externalToken` (or `useCookieAuth`), `apiBaseUrl=""` for same-origin proxy, and `requireConsent={false}` if handled upstream |
| **Image storage target** | `backend/app/storage.py` | Implement the 3-method `StorageBackend` Protocol for S3, R2, or GCS and return it from `get_storage()` |

## Security and Verification

All automated checks run against real PostgreSQL and a live Docker Compose stack (no SQLite mocks):

- **Backend (`11/11` tests passing):** `ruff check`, `alembic upgrade head && alembic check` (zero schema drift), and `pytest` covering auth, EXIF transpose + metadata removal, spoofed `.jpg` rejection (`400`), oversize rejection (`413`), cross-user IDOR (`403`/`401`), expired/wrong-audience JWTs (`401`), `slowapi` rate limiting (`429`), concurrent same-pose uploads (zero orphans), and `IntegrityError` cleanup (`409`).
- **Frontend:** Next.js `15.5.29` (CVE-2025-66478 patched), `npm run lint` (zero warnings), `npx tsc --noEmit`, and standalone `next build`.
- **Headless Browser E2E (`10/10` steps passing):** Playwright Chromium test covering registration, consent gate, live fake webcam capture, file-upload fallback, quality banner, retake with zero orphan files, full page reload persistence, session submit, User B `403` IDOR check, `390×844` mobile layout, camera-denied recovery, and staged-preview preservation on failed uploads.

<details>
<summary><strong>Local Test Commands</strong></summary>

```bash
# Backend lint, migration check, and pytest inside Docker
docker build --target dev -t oral-backend-dev:local ./backend
docker run --rm oral-backend-dev:local ruff check app alembic tests

# Frontend lint, typecheck, and production build
cd frontend
npm ci
npm run lint
npx tsc --noEmit
npm run build

# End-to-end Playwright verification (against running docker compose stack)
cd e2e
npm ci
npm run verify
```

</details>

## Out of Scope in V1

- Clinic staff dashboard and multi-patient review queues
- Client-side ML landmark tracking (e.g. MediaPipe)
- Built-in S3/GCS cloud storage driver (isolated behind `StorageBackend` in `backend/app/storage.py` for V2)
- Real smartphone HTTPS testing requires deploying behind HTTPS (browsers block `getUserMedia` on non-localhost HTTP; file upload still works everywhere)

## Contributing, Security, and License

- Read [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a pull request.
- Review [`SECURITY.md`](./SECURITY.md) for deployment security notes and private vulnerability reporting.
- Licensed under the [MIT License](./LICENSE).
