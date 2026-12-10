# Security Policy

## How Patient Photos Are Protected

- **Owner-only access:** Photos are never placed in a public static folder. `GET /api/v1/photos/{photo_id}/file` checks `photo.user_id == current_user.id` and returns `Cache-Control: private, no-store` plus `X-Content-Type-Options: nosniff`.
- **Upload validation & EXIF removal:** Every upload is capped at `MAX_UPLOAD_MB` (default `10 MB`), checked by magic bytes and decoded with Pillow (JPEG, PNG, WebP only). Pixels are auto-oriented and re-encoded to strip GPS and device EXIF metadata, then stored under server-generated UUIDv4 filenames.
- **Auth & abuse limits:** Passwords use Argon2id (`pwdlib`), JWTs verify `iss`, `aud`, `exp`, `iat`, and `type`, and `slowapi` rate-limits register (`10/min`), login (`15/min`), and upload (`60/min`) routes.
- **Container hardening:** Both the backend and frontend containers run as non-root OS users, and the local PostgreSQL port binds only to `127.0.0.1`.

## Production Deployment Notes

- Replace all default credentials in `.env` before deploying outside local development.
- Serve the app over HTTPS in staging and production (mobile browsers require HTTPS for `getUserMedia`).
- If running multiple backend replicas, point `slowapi` at a shared Redis store and prefer HttpOnly session cookies via `<OralCapturePage useCookieAuth />`.

## Reporting a Vulnerability

Do not open a public issue for security bugs. Contact the repository maintainer privately via GitHub Security Advisories or direct message with steps to reproduce, affected endpoints, and suggested impact.
