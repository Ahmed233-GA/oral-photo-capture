# Project Progress — Oral Photo Capture Module

**Status:** COMPLETE (All Milestones 0–4 Verified & Passed)
**Target Directory:** `D:\Projects File\Google-Antigravity-Files\01-Projects\oral-photo-capture`

## Completed Milestones
- [x] **Milestone 0 — Workspace Init, Environment Check & Online Course Mastery**
  - Initialized local Git repo, verified environment versions, studied all 3 assigned YouTube courses online (zero downloaded videos), and mapped them in `docs/course-blueprint.md`.
- [x] **Milestone 1 — PostgreSQL Schema, Alembic Migrations & FastAPI REST API (`backend/`)**
  - Built modular FastAPI `/api/v1` backend, PostgreSQL schema with UTC `timestamptz`, FK indexes, `CHECK` & `UNIQUE` constraints, Argon2id + PyJWT auth, Pillow magic-byte image validation, UUIDv4 local disk storage behind `StorageBackend` Protocol, Alembic `0001_initial_schema.py`, and non-root `python:3.12-slim` Dockerfile.
  - Verified against real `postgres:16.6-alpine`: `ruff check` (0 issues), `alembic upgrade head && alembic check` (0 drift), `pytest` (6 passed).
- [x] **Milestone 2 — Single-Page Next.js Guided Oral Photo Capture Frontend (`frontend/`)**
  - Built Next.js 15.5.29 (patched CVE-2025-66478) App Router + TypeScript + Tailwind CSS standalone app isolated inside `src/features/oral-capture/` with `/capture` route and 5 clinical SVG placeholder guides.
  - Verified `npm run lint` (0 errors/warnings), `npx tsc --noEmit` (0 errors), `npm run build` (clean standalone output).
- [x] **Milestone 3 — Full-Stack Docker Compose Stack (`compose.yaml`)**
  - Built non-root `node:22.14.0-alpine` frontend Dockerfile, root `compose.yaml` with named volumes (`oral_pg_data`, `oral_upload_data`), healthchecks, and `127.0.0.1:5432` DB binding.
  - Verified `docker compose up --build -d` -> all 3 services (`db`, `backend`, `frontend`) healthy; HTTP 200 on `/readyz`, `/docs`, and `/capture`.
- [x] **Milestone 4 — Unattended Headless Playwright E2E, Security Audit & Handoff Docs**
  - Ran headless Chromium Playwright E2E (`e2e/verify-e2e.mjs`) with fake webcam + file-upload fallback + retake (zero orphans) + full page reload persistence + submit + User B IDOR `403`/`401` checks: **7/7 steps PASSED**, 0 console errors.
  - Saved 3 verification screenshots (`docs/verification/01-guided-capture.png`, `02-review-submitted.png`, `03-fastapi-swagger.png`) + `docs/verification/e2e-results.json`.
  - Audited running containers (non-root `appuser` + `nextjs`), live Postgres constraints/indexes, `.env` gitignore, and zero video downloads.
  - Finalized `docs/merge-guide.md`, `docs/study-cheat-sheet.md`, and `README.md`.
- [x] **Post-Build Hardening & Polish Pack (Approved)**
  - Added EXIF auto-orientation + GPS/device metadata stripping in `backend/app/storage.py`.
  - Added `slowapi` rate limiting (`10/min` register, `15/min` login, `60/min` upload), strict JWT `iss`/`aud`/`type` claim checks, and security headers (`9/9` pytest tests passing against real Postgres).
  - Added zero-dependency client-side brightness & blur quality advisory check in `CameraCapturePanel.tsx`.
  - Expanded Playwright E2E to `9/9` checks (added quality banner check, `390×844` mobile layout overflow check, camera-denied recovery UI, and spoofed-file UI error -> `docs/verification/04-mobile-fallback.png`).
  - Generated validated interactive HTML architecture diagram (`docs/architecture-diagram.html`) via Archify (`showcase` + `browser-check` passed).

## RESUME HERE
Project is **COMPLETE**. The full Docker Compose stack (`db`, `backend`, `frontend`) is left running and healthy for immediate morning inspection:
- Frontend: `http://127.0.0.1:3000/capture`
- FastAPI Swagger UI: `http://127.0.0.1:8000/docs`
- Restart anytime with: `docker compose up --build -d`
