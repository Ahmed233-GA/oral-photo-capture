# Developer Study Cheat Sheet — Oral Photo Capture Module

A quick, plain-English reference tying every concept from the 3 assigned freeCodeCamp YouTube courses directly to exact files in this repository so you can explain any design choice confidently during team review.

---

## 1. Python Foundations (Course 1 — Beau Carnes)

| Concept | Where It Lives | How to Explain It Simply |
| --- | --- | --- |
| Type hints & dataclasses | `backend/app/poses.py`, `backend/app/storage.py` | Every function declares its input/output types (`str`, `int`, `UUID`, `bytes`). `@dataclass(frozen=True)` keeps pose definitions immutable. |
| Classes & Protocols (OOP) | `backend/app/storage.py` | `StorageBackend` is a Python `Protocol` (interface), and `LocalDiskStorage` implements it so switching to S3 later does not touch route logic. |
| Error handling (`try`/`except`) | `backend/app/routers/photos.py`, `backend/app/storage.py` | If a PostgreSQL `commit()` fails after saving an image to disk, the `except` block rolls back the DB and deletes the file so nothing leaks. |
| Safe File I/O | `backend/app/storage.py` | Files are written atomically (`.tmp-*` then `os.replace`) using server-generated UUIDv4 names so client filenames can never cause path traversal. |
| Package structure | `backend/app/` & `backend/app/routers/` | Each domain has its own module (`auth`, `poses`, `sessions`, `photos`) rather than one giant `main.py`. |

---

## 2. FastAPI + PostgreSQL API Development (Course 2 — Sanjeev Thiyagarajan)

| Concept | Where It Lives | How to Explain It Simply |
| --- | --- | --- |
| App factory, CORS, lifespan | `backend/app/main.py` | `create_app()` mounts `/api/v1` routers, configures strict CORS origins, and exposes `/healthz` (process alive) and `/readyz` (`SELECT 1` on Postgres). Uses modern `lifespan` instead of deprecated `@app.on_event`. |
| Environment settings | `backend/app/config.py` | `pydantic-settings` reads `.env` and crashes fast at startup if `DATABASE_URL` or `JWT_SECRET_KEY` is missing. |
| Pydantic v2 schemas | `backend/app/schemas.py` | Separate `Create` and `Read` models ensure `password_hash` and raw disk `storage_key` are never returned in JSON responses. |
| SQLAlchemy 2.0 ORM | `backend/app/models.py`, `backend/app/database.py` | Three tables: `users`, `photo_sessions`, and `oral_photos`. Uses UTC `timestamptz`, indexed foreign keys (`ON DELETE CASCADE`), `CHECK` constraints, and `UNIQUE(session_id, pose_key)`. |
| Alembic migrations | `backend/alembic/versions/0001_initial_schema.py` | Schema changes are version-controlled via `alembic upgrade head` instead of `Base.metadata.create_all()`. Verified with `alembic check` (zero drift). |
| Auth & JWT (`Depends`) | `backend/app/security.py`, `backend/app/oauth2.py` | Passwords use Argon2id (`pwdlib[argon2]`, modern upgrade over `passlib`). Tokens use `PyJWT`. `get_current_user` is injected via `Depends()` and is the single swap point when merging. |
| Ownership / IDOR defense | `backend/app/routers/sessions.py`, `backend/app/routers/photos.py` | Every route checks `session.user_id == current_user.id` or `photo.user_id == current_user.id` and returns `403 Forbidden` for any other user. |
| Short DB transactions | `backend/app/routers/photos.py` | Images are validated by Pillow and written to disk **outside** open Postgres transactions so slow disk/network I/O never locks DB rows. |
| Pytest against real Postgres | `backend/tests/conftest.py`, `backend/tests/test_api.py` | Uses FastAPI `dependency_overrides` with a real `postgres:16.6-alpine` database — never mocked with SQLite. |

---

## 3. Docker & Docker Compose (Course 3 — Mumshad Mannambeth)

| Concept | Where It Lives | How to Explain It Simply |
| --- | --- | --- |
| Pinned lightweight images | `backend/Dockerfile`, `frontend/Dockerfile`, `compose.yaml` | Uses exact pinned versions (`python:3.12-slim`, `node:22.14.0-alpine`, `postgres:16.6-alpine`) — never `latest`. |
| Multi-stage builds & caching | `backend/Dockerfile`, `frontend/Dockerfile` | Copies `requirements.txt` / `package-lock.json` before source code so Docker caches dependency layers; builds Next.js with `output: "standalone"` for a tiny production image. |
| Non-root containers | `backend/Dockerfile`, `frontend/Dockerfile` | Backend runs as `appuser` (uid 1001) and frontend runs as `nextjs` (uid 1001). |
| Healthchecks & startup order | `compose.yaml` | `backend` waits for `db` (`condition: service_healthy` via `pg_isready`), and `frontend` waits for `backend` (`/readyz` HTTP 200). Zero `sleep` hacks. |
| Named volumes & internal DNS | `compose.yaml` | `oral_pg_data` persists PostgreSQL tables and `oral_upload_data` persists uploaded photos across container restarts. Backend reaches Postgres using Docker's internal DNS hostname `db`. |

---

## 4. Likely Team Lead Questions & Short Answers

1. **"How do we swap in our real clinic mouth reference images?"**
   Drop them in `frontend/public/guides/` and update the 5 paths in `frontend/src/features/oral-capture/config/mouthPoses.ts` (and mirror any pose key changes in `backend/app/poses.py`).
2. **"How does this plug into our existing user login?"**
   Pass the existing JWT into `<OralCapturePage externalToken={token} />` on the frontend, and replace `get_current_user` in `backend/app/oauth2.py` on the backend.
3. **"What stops a patient from uploading a fake `.jpg` script or seeing another patient's mouth photos?"**
   Uploads are verified by magic bytes and decoded with Pillow (JPEG/PNG/WebP only), stored with random UUIDv4 filenames, and streamed only through an authenticated owner-checked endpoint (`403` for any other user).
4. **"What happens if a patient retakes a photo?"**
   The unique constraint `UNIQUE(session_id, pose_key)` updates the same row cleanly, commits to PostgreSQL, and then deletes the old file from disk — leaving zero duplicate rows and zero orphan files.
