# Decision Log — Oral Photo Capture Module

Every autonomous design choice, assumption, and environment finding is recorded here so the team lead can review or change any decision quickly.

---

## Verified Environment Snapshot (2026-12-10)
- **Target Directory:** `D:\Projects File\Google-Antigravity-Files\01-Projects\oral-photo-capture`
- **Git:** `2.55.0.windows.3` (local repo only; zero remote pushes)
- **Docker Engine:** `29.6.2` (running with WSL 2)
- **Docker Compose:** `v5.3.1`
- **Node.js / npm:** `v24.15.0` / `11.12.1` (npm cache on `D:\Projects File\Claude code\10-Cache\npm`)
- **Playwright Browsers:** Pre-installed on `D:\Projects File\Claude code\09-Development-Tools\playwright-browsers` (`chromium-1255`, `chromium_headless_shell-1255`)
- **Python Strategy:** Host uses `py.exe` without `python` on PATH; all backend tooling (`alembic`, `pytest`, `ruff`) runs inside the pinned `python:3.12-slim` Docker image against the real `postgres:16.6-alpine` container for 100% deterministic overnight execution.

---

## Architectural & Design Decisions

### D1. Password Hashing & JWT Libraries (`pwdlib[argon2]` + `PyJWT`)
- **Decision:** Use `pwdlib[argon2]` (Argon2id) for password hashing and `PyJWT` for HS256 JWT tokens.
- **Alternatives Considered:** `passlib[bcrypt]` + `python-jose` (used in the 2021 Course 2 video).
- **Reason:** `passlib` and `python-jose` are unmaintained and exhibit compatibility breaks on Python 3.12+ and `bcrypt>=4.1`. FastAPI's own official documentation now recommends `pwdlib[argon2]` and `PyJWT`.
- **How to Change Later:** Only `backend/app/security.py` and `backend/app/oauth2.py` touch hashing and JWT signing. If the team lead's main repo already verifies JWTs or uses another auth provider, replace `get_current_user` in `backend/app/oauth2.py`.

### D2. Default Mouth Poses Registry (5 Standard Dental Views)
- **Decision:** Define 5 standard clinical poses (`front_bite`, `upper_arch`, `lower_arch`, `left_buccal`, `right_buccal`) in one config file on frontend (`frontend/src/features/oral-capture/config/mouthPoses.ts`) and one matching registry on backend (`backend/app/poses.py`), backed by clean medical-style SVG placeholder guides in `frontend/public/guides/`.
- **Alternatives Considered:** Hardcoding pose cards in JSX or fetching guide images from external URLs.
- **Reason:** The project lead has not yet supplied the final clinic reference photos or final angle list. Centralizing poses makes swapping real photos or adding/removing poses a 2-minute edit.
- **How to Change Later:** Drop real clinic reference `.jpg`/`.webp` photos into `frontend/public/guides/`, update `guideImageUrl` and pose keys in `mouthPoses.ts` and `backend/app/poses.py`.

### D3. PostgreSQL Schema & User Identity Assumption
- **Decision:** Create `users` (`BIGINT` identity PK), `photo_sessions` (`UUID` PK), and `oral_photos` (`UUID` PK) with UTC `timestamptz`, FK indexes, `CHECK` constraints, and `UNIQUE(session_id, pose_key)`.
- **Alternatives Considered:** Using UUID for `users.id` or storing raw base64 images inside Postgres columns.
- **Reason:** Storing binary images on disk (via a swappable `StorageBackend` Protocol) and keeping metadata + foreign keys in Postgres avoids DB bloat and keeps transactions short. `BIGINT` identity PK on `users` matches Course 2 conventions cleanly.
- **How to Change Later:** If the main project's existing `users` table uses `UUID` primary keys, update `user_id` column type in `models.py` and the Alembic migration as documented in `docs/merge-guide.md`.

### D4. Storage Abstraction (`StorageBackend` Protocol + Local Disk Volume)
- **Decision:** Store uploaded images in a Docker named volume (`oral_upload_data`) using UUIDv4 filenames (`<uuid>.<ext>`), validated via Pillow magic-byte decoding and served only through authenticated owner-checked `GET /api/v1/photos/{photo_id}/file`.
- **Alternatives Considered:** Public static folder or hardcoding AWS S3 boto3 calls.
- **Reason:** Patient mouth photos are sensitive medical images and must never be publicly accessible. The `StorageBackend` Protocol lets the lead swap in S3/GCS/Azure Blob without touching routers.
- **How to Change Later:** Implement `S3StorageBackend` matching `StorageBackend` in `backend/app/storage.py` and swap the dependency in `get_storage()`.

### D5. Authenticated Image Rendering in Next.js
- **Decision:** Fetch protected photo bytes via `fetch(..., { headers: { Authorization: Bearer ... } })` and render via `URL.createObjectURL(blob)` with automatic cleanup (`URL.revokeObjectURL`).
- **Alternatives Considered:** Putting JWT in query string (`?token=...`) or making images public.
- **Reason:** Query-string tokens leak into server logs and browser history; `Authorization` header + blob URL keeps images private while working seamlessly across reloads.
- **How to Change Later:** If the main app migrates to HttpOnly session cookies, `<img src="/api/v1/photos/{id}/file" />` works directly with `credentials: "include"`.

### D6. Login Endpoint Compatibility (Form + JSON)
- **Decision:** Support standard OAuth2 form-encoded login (`application/x-www-form-urlencoded` via `OAuth2PasswordRequestForm`, matching Course 2 and Swagger UI's Authorize button) on `POST /api/v1/auth/login`.
- **Alternatives Considered:** Custom JSON-only login body.
- **Reason:** Matches Course 2 directly and makes FastAPI Swagger `/docs` "Authorize" button work out of the box for the team lead's manual testing.
- **How to Change Later:** Keep or add a JSON login route in `backend/app/routers/auth.py` if needed.

### D7. Security & Verification Fixes Applied During Build
- **Next.js CVE Patch (`15.2.4` -> `15.5.29`):** Upgraded `next` and `eslint-config-next` to `15.5.29` after npm flagged CVE-2025-66478 during Milestone 2 dependency install.
- **Continuous `<video>` Mount in `CameraCapturePanel.tsx`:** Kept `<video>` mounted continuously while overlaying the staged preview image on top (`z-10`) after headless Playwright E2E caught that unmounting `<video>` during preview dropped `srcObject` on subsequent poses.
- **Alembic Schema Parity:** Removed redundant `uq_users_email` constraint in `0001_initial_schema.py` (since `ix_users_email` is already a unique index) so `alembic check` reports zero drift.

### D8. Post-Build Quality & Hardening Pack (User Approved)
- **EXIF Auto-Orientation & Metadata Stripping (`backend/app/storage.py`):** Applied `ImageOps.exif_transpose` and clean Pillow pixel re-encoding to fix rotated phone photos, strip patient GPS/device EXIF metadata, and neutralize trailing polyglot payloads.
- **Rate Limiting & JWT Claim Binding (`backend/app/rate_limit.py`, `backend/app/oauth2.py`, `backend/app/main.py`):** Added `slowapi==0.1.9` limits on register (`10/min`), login (`15/min`), and upload (`60/min`), strict `iss`/`aud`/`type` JWT validation, and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
- **Client-Side Blur & Lighting Check (`frontend/src/features/oral-capture/lib/imageQuality.ts`):** Added zero-dependency Canvas Rec. 709 brightness + Laplacian variance sharpness advisory banner inside `CameraCapturePanel.tsx`.
- **Interactive Architecture Diagram (`docs/architecture-diagram.html`):** Built and validated via Archify (`showcase` quality, real Chromium `browser-check` passed, 3 guided views).

---

## MORNING QUEUE
*(Empty — all Milestones 0 through 4 passed with zero unresolved blockers.)*
