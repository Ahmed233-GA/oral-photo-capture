# Team Lead Merge & Integration Guide

This module was built to be **standalone-testable today** and **cleanly droppable into your main project** without rewriting components or untangling business logic.

---

## 1. Quick Standalone Smoke Test (Before Merging)

From the project root:

```bash
cp .env.example .env
docker compose up --build -d
```

- **Guided Capture UI:** `http://127.0.0.1:3000/capture`
- **FastAPI Interactive Swagger Docs:** `http://127.0.0.1:8000/docs`
- **Readiness Check:** `http://127.0.0.1:8000/readyz`

---

## 2. Drop-In Checklist for the Main Project

### A. Frontend (Next.js App Router)
1. **Copy one folder:** Copy `frontend/src/features/oral-capture/` into your main Next.js app's `src/features/oral-capture/`.
2. **Copy guide images:** Copy `frontend/public/guides/` into your main app's `public/guides/`.
3. **Add one route:** Create (or link) `src/app/capture/page.tsx`:
   ```tsx
   import { OralCapturePage } from "@/features/oral-capture/OralCapturePage";

   export default function CaptureRoutePage() {
     // Option A — Bearer token from your existing auth context (skips AuthGateCard & /auth/me failure):
     return (
       <OralCapturePage
         externalToken={yourExistingAuthToken}
         externalUser={{ full_name: currentUser.name, email: currentUser.email }}
         apiBaseUrl="" // optional: use "" for same-origin proxy, or omit to read NEXT_PUBLIC_API_BASE_URL
         requireConsent={true} // set false if your host app already records consent upstream
       />
     );

     // Option B — HttpOnly cookie auth (sends credentials: "include" without JS bearer token):
     // return <OralCapturePage useCookieAuth apiBaseUrl="" externalUser={currentUser} />;
   }
   ```
4. **Configure API base URL:** Set `NEXT_PUBLIC_API_BASE_URL` to your main FastAPI origin, or set `NEXT_PUBLIC_API_BASE_URL=""` (or pass `apiBaseUrl=""`) when proxied behind the same domain.
5. **Install icons dependency (if not already installed):** `lucide-react`.
6. **Optional clean handoff branch:** Personal learning/tracking files (`todos.txt`, `progress.md`, `decision_log.md`, `docs/course-blueprint.md`, `docs/study-cheat-sheet.md`) live at the repo root / `docs/` for study reference and are not imported by `backend/` or `frontend/` — omit them when copying `backend/` and `frontend/src/features/oral-capture/` into your main project.

---

### B. Swapping in Final Clinic Reference Mouth Photos (2-Minute Edit)
All mouth angles and reference images are driven from **two synchronized config files** — no React component JSX needs editing:

1. Drop your final clinic reference photos (`.jpg` or `.webp`) into `public/guides/`.
2. Update `frontend/src/features/oral-capture/config/mouthPoses.ts`:
   - Change `guideImageUrl` to your real photo paths (e.g., `/guides/front-bite.jpg`).
   - Set `isPlaceholderGuide: false`.
   - Add, remove, or rename `poseKey`, `title`, `patientInstruction`, and `tips` as needed.
3. Mirror the exact same `pose_key` list in `backend/app/poses.py` (`MOUTH_POSES`).

---

### C. Backend (FastAPI + PostgreSQL + Alembic)
1. **Mount routers:** Include `poses.router`, `sessions.router`, and `photos.router` from `backend/app/routers/` on your main FastAPI app under `/api/v1`. (Skip `auth.router` if your main project already handles login/registration.)
2. **Swap authentication in ONE file:** Open `backend/app/oauth2.py` and replace `get_current_user` with your main project's existing auth dependency returning your `User` object (must expose `.id`).
3. **Adapt PostgreSQL migration to your existing `users` table:**
   - Open `backend/alembic/versions/0001_initial_schema.py`.
   - If your main database already has a `users` table, remove the `users` table creation block and keep only `photo_sessions` and `oral_photos`.
   - **Important:** If your existing `users.id` column is `UUID` instead of `BIGINT`, change `user_id` from `BigInteger` to `postgresql.UUID(as_uuid=True)` in `backend/app/models.py` (`PhotoSession.user_id`, `OralPhoto.user_id`) and in the Alembic migration.
4. **Apply migration:** Run `alembic upgrade head`.

---

### D. Optional Cloud Object Storage (S3 / GCS / Azure Blob)
By default, images are stored in the `oral_upload_data` Docker volume via `LocalDiskStorage` (`backend/app/storage.py`) using UUIDv4 filenames and Pillow magic-byte validation.

To move image binaries to S3 or GCS:
1. Implement a class matching the 3-method `StorageBackend` `Protocol` in `backend/app/storage.py`:
   - `save(self, data: bytes, extension: str) -> str`
   - `resolve_path(...)` / stream bytes (or return a short-lived signed URL / `StreamingResponse` inside `photos.py`)
   - `delete(self, storage_key: str) -> None`
2. Swap the returned backend inside `get_storage()` in `backend/app/storage.py`.

---

## 3. Security Guarantees Preserved After Merge
- **No public patient photo folder:** Photos are served only via `GET /api/v1/photos/{photo_id}/file` with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.
- **Strict ownership enforcement (anti-IDOR):** Every session and photo endpoint checks `resource.user_id == current_user.id` (returns `403` otherwise).
- **Untrusted upload defense:** Streams are capped at `MAX_UPLOAD_MB` (`413` on overflow), verified by magic bytes + full Pillow decode (JPEG/PNG/WebP only), and saved under server-generated UUIDv4 filenames outside open DB transactions.
