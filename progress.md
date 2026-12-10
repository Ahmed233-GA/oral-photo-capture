# Project Progress — Oral Photo Capture Module

**Status:** IN PROGRESS (Milestone 2 Complete -> Starting Milestone 3)
**Target Directory:** `D:\Projects File\Google-Antigravity-Files\01-Projects\oral-photo-capture`

## Completed Milestones
- [x] **Milestone 0 — Workspace Init, Environment Check & Online Course Mastery**
  - Initialized local Git repository, verified environment versions, inspected all 3 assigned YouTube courses online, wrote `docs/course-blueprint.md`.
- [x] **Milestone 1 — PostgreSQL Schema, Alembic Migrations & FastAPI REST API (`backend/`)**
  - Built FastAPI REST API, PostgreSQL schema via Alembic (`0001_initial_schema.py`), Pillow magic-byte validation, Argon2id + PyJWT auth, owner-only photo streaming, and pytest suite.
  - Verified inside `python:3.12-slim` against real `postgres:16.6-alpine`: `ruff check` (0 issues), `alembic upgrade head && alembic check` (0 drift), `pytest` (6 passed).
- [x] **Milestone 2 — Single-Page Next.js Guided Oral Photo Capture Frontend (`frontend/`)**
  - Built Next.js 15.5.29 (patched) App Router + TypeScript + Tailwind CSS (`output: "standalone"`).
  - Isolated entire feature inside `src/features/oral-capture/` with single route `/capture` (and `/` redirect).
  - Created 5 clean clinical SVG placeholder guides in `public/guides/` driven by `config/mouthPoses.ts`.
  - Built `apiClient.ts`, `AuthGateCard.tsx`, `PoseReferenceCard.tsx`, `CameraCapturePanel.tsx` (live `getUserMedia` + mirror/flip + alignment overlays + instant preview/retake + file-upload fallback), `SessionReviewGrid.tsx` (authenticated blob URL previews + submit), and `OralCapturePage.tsx`.
  - Verified `npm run lint` (0 errors/warnings), `npx tsc --noEmit` (0 errors), and `npm run build` (clean standalone output).

## Remaining Milestones
- [ ] **Milestone 3** — Full-Stack Docker Compose Stack (`compose.yaml`) & Live Health Checks
- [ ] **Milestone 4** — Unattended Headless Playwright E2E Verification, Security Audit & Handoff Docs

## RESUME HERE
Next action: Build Milestone 3 (`frontend/Dockerfile`, root `compose.yaml`, `.env.example`, local `.env`, and run `docker compose up --build -d` with live health checks on Postgres, FastAPI `/readyz` + `/docs`, and Next.js `/capture`).
