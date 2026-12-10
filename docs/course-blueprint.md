# Course Blueprint — Grounding the Oral Photo Capture Module in the 3 Assigned Courses

This document maps the exact topics, conventions, and patterns from the three freeCodeCamp YouTube courses assigned by the project lead directly to this codebase. All three courses were inspected online (no video files downloaded). Where newer library standards or security practices are used, they are explicitly marked as **Modern production upgrade over video**.

---

## Course 1 — Python Foundations
- **Source:** freeCodeCamp — *Python for Beginners – Full Course* by Beau Carnes (`https://www.youtube.com/watch?v=eWRfhZUzrAc&list=PLWKjhJtqVAbnqBxcdjVGgT3uVR10bzTEB&index=2`)
- **Core Syllabus Covered:**
  1. Variables, expressions, strings, numbers, booleans, and operators
  2. Control flow (`if`/`elif`/`else`), `for`/`while` loops, and functions with return values & scope
  3. Built-in data structures (`list`, `dict`, `tuple`, `set`)
  4. Object-Oriented Programming (classes, instances, methods, encapsulation)
  5. Modules, packages, imports, type annotations, exception handling (`try`/`except`/`finally`), file I/O, `pip`, and virtual environments

### How Course 1 Maps to This Codebase

| Course 1 Concept | Codebase Location | Notes |
| --- | --- | --- |
| Type annotations (`str`, `int`, `UUID`, `Protocol`) | `backend/app/schemas.py`, `backend/app/storage.py`, `backend/app/poses.py` | **Modern production upgrade over video:** Full PEP 604 union syntax (`X \| None`) and `typing.Protocol` for swappable storage backends. |
| Classes & OOP encapsulation | `backend/app/storage.py` (`LocalDiskStorage`), `backend/app/models.py` | Clean object boundaries separate disk storage from HTTP routing and DB models. |
| Dictionaries, lists, immutable dataclasses | `backend/app/poses.py` | Defines the 5 default mouth poses in one strongly-typed registry. |
| Modules & package imports | `backend/app/` + `backend/app/routers/` | Clean Python package hierarchy (`__init__.py`) preventing circular imports. |
| Exceptions (`try`/`except`) & safe file I/O | `backend/app/storage.py`, `backend/app/routers/photos.py` | Safe atomic file write, Pillow decoding error handling, and orphan-file cleanup on failure. |
| Dependency isolation (`pip` / `venv` -> container) | `backend/requirements.txt`, `backend/Dockerfile` | Dependencies are pinned inside a clean `python:3.12-slim` image. |

---

## Course 2 — FastAPI + PostgreSQL REST API Development
- **Source:** freeCodeCamp — *Python API Development - Comprehensive Course for Beginners* by Sanjeev Thiyagarajan (`https://www.youtube.com/watch?v=0sOvCWFmrtA`, companion repo: `Sanjeev-Thiyagarajan/fastapi-course`)
- **Core Syllabus Covered:**
  1. FastAPI routing, path/query parameters, HTTP status codes, and OpenAPI Swagger docs (`/docs`)
  2. Pydantic schemas for strict input validation and safe response serialization
  3. PostgreSQL setup, primary/foreign keys, constraints, and SQLAlchemy ORM models
  4. Modular `APIRouter` organization (`app/routers/`)
  5. Authentication & security: password hashing, OAuth2 password flow, JWT access tokens, `get_current_user` dependency
  6. Database migrations with Alembic (`alembic/versions/`) instead of `Base.metadata.create_all()`
  7. CORS middleware (`CORSMiddleware`) for browser frontends
  8. Configuration via environment variables (`app/config.py`)
  9. Automated testing with `pytest`, `TestClient`, and isolated test database fixtures (`conftest.py`)

### How Course 2 Maps to This Codebase

| Course 2 Concept | Codebase Location | Upgrade / Alignment Note |
| --- | --- | --- |
| FastAPI app setup, CORS, router mounting | `backend/app/main.py` | **Modern production upgrade over video:** Uses FastAPI `lifespan` context manager instead of deprecated `@app.on_event`, mounts routers under `/api/v1`, and adds `/healthz` + `/readyz`. |
| Pydantic schemas (Create / Read / Token) | `backend/app/schemas.py` | **Modern production upgrade over video:** Pydantic v2 (`ConfigDict(from_attributes=True)` instead of v1 `class Config: orm_mode = True`). Separate request/response models so `password_hash` can never leak. |
| Settings & `.env` loading | `backend/app/config.py` | **Modern production upgrade over video:** Uses `pydantic-settings` v2 (`BaseSettings` + `SettingsConfigDict`) with fail-fast startup validation. |
| SQLAlchemy ORM & session dependency (`get_db`) | `backend/app/database.py`, `backend/app/models.py` | **Modern production upgrade over video:** SQLAlchemy 2.0 typed `Mapped[...]` + `mapped_column(...)`, `psycopg` v3 driver, UTC `DateTime(timezone=True)`, explicit DB-level `CHECK`, `UNIQUE`, and foreign key indexes. |
| Alembic database migrations | `backend/alembic/` | Alembic manages all schema creation (`alembic upgrade head`); `create_all()` is disabled in production app startup just as Course 2 teaches. |
| Password hashing & OAuth2/JWT | `backend/app/security.py`, `backend/app/oauth2.py` | **Modern production upgrade over video:** Uses `pwdlib[argon2]` (Argon2id) + `PyJWT` instead of unmaintained `passlib[bcrypt]` + `python-jose` (which break on Python 3.12+ / bcrypt 4+). `get_current_user` is isolated in `oauth2.py` as a 1-file swap point for the lead's auth. |
| Domain routers (`auth`, `poses`, `sessions`, `photos`) | `backend/app/routers/` | Follows Course 2's router split pattern with strict ownership checks (preventing IDOR) and multipart image upload with Pillow magic-byte validation (**Modern production upgrade over video**). |
| Pytest + fixtures + real Postgres | `backend/tests/conftest.py`, `backend/tests/test_api.py` | Runs against a real PostgreSQL test database using FastAPI `dependency_overrides` for `get_db` and temporary upload directories. |

---

## Course 3 — Docker & Docker Compose Containerization
- **Source:** freeCodeCamp — *Docker Tutorial for Beginners - A Full DevOps Course on How to Run Applications in Containers* by Mumshad Mannambeth / KodeKloud (`https://www.youtube.com/watch?v=fqMOX6JJhGo`)
- **Core Syllabus Covered:**
  1. Containers vs. VMs, images vs. running containers, container lifecycle
  2. Port mapping (`-p`), environment variables (`-e`), and lightweight base images (`slim`, `alpine`)
  3. Persistent storage: named Docker volumes vs. bind mounts
  4. Writing clean `Dockerfile`s with layer caching, `.dockerignore`, `CMD`/`ENTRYPOINT`, and multi-stage builds
  5. Container networking and internal DNS resolution by Compose service name (`db`, `backend`)
  6. Multi-container stacks with Docker Compose (`compose.yaml`)

### How Course 3 Maps to This Codebase

| Course 3 Concept | Codebase Location | Upgrade / Alignment Note |
| --- | --- | --- |
| Lightweight pinned base images | `backend/Dockerfile` (`python:3.12-slim`), `frontend/Dockerfile` (`node:22.14.0-alpine`), `compose.yaml` (`postgres:16.6-alpine`) | Exact pinned tags (never `latest`) for deterministic builds. |
| Layer caching & `.dockerignore` | `backend/.dockerignore`, `frontend/.dockerignore` | Copies dependency manifests (`requirements.txt`, `package.json`) before source code so rebuilds reuse cached layers. |
| Multi-stage production builds & non-root users | `frontend/Dockerfile`, `backend/Dockerfile` | **Modern production upgrade over video:** Next.js `output: "standalone"` multi-stage image and dedicated non-root OS users in both app containers. |
| Named volumes for state persistence | `compose.yaml` (`oral_pg_data`, `oral_upload_data`) | Database rows and uploaded mouth photos survive container restarts and rebuilds. |
| Internal Docker DNS & service healthchecks | `compose.yaml` (`db` -> `backend` -> `frontend`) | **Modern production upgrade over video:** Uses `compose.yaml` without obsolete `version:` key, `pg_isready` + `/readyz` healthchecks, `depends_on: condition: service_healthy`, and binds host Postgres strictly to `127.0.0.1:5432`. |
