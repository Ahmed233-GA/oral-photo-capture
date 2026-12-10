# GitHub Launch Kit (Repository Settings Helper)

Use these exact settings when publishing the repository on GitHub.

## 1. Repository "About" Description (148 chars)
```text
Guided dental and oral photo capture module with Next.js 15, FastAPI, PostgreSQL, Alembic, EXIF stripping, and one-command Docker Compose.
```

## 2. Recommended GitHub Topics (10 tags)
```text
fastapi nextjs postgresql docker-compose dental telemedicine medical-imaging alembic playwright webrtc
```

## 3. Social Preview Image (Settings -> General -> Social preview)
- Upload `docs/images/hero-capture.png` (or crop to `1280x640`) so links shared on LinkedIn, X, Discord, or Slack show a crisp preview of the guided capture screen.

## 4. Push Commands (Run Only When Ready)
```powershell
git remote add origin https://github.com/ahmedatia-cyber/oral-photo-capture.git
git branch -M main
git push -u origin main
```

## 5. Optional: Clean Release Branch Without Personal Study Notes
If you want a branch for your team lead without local tracking or study notes (`todos.txt`, `progress.md`, `decision_log.md`, `docs/course-blueprint.md`, `docs/study-cheat-sheet.md`), create a separate branch so you keep your notes on `main`:

```powershell
git checkout -b handoff-clean
git rm todos.txt progress.md decision_log.md docs/course-blueprint.md docs/study-cheat-sheet.md docs/github-launch-kit.md
git commit -m "chore: strip local study notes for team handoff branch"
```
