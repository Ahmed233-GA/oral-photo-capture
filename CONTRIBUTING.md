# Contributing

Thank you for helping improve this module. Keep changes small, focused, and easy to merge into an existing Next.js + FastAPI codebase.

## Local Setup

```bash
cp .env.example .env
docker compose up --build -d
```

- Frontend: `http://127.0.0.1:3000/capture`
- API docs: `http://127.0.0.1:8000/docs`

## Checks to Run Before Opening a PR

### Backend (inside Docker against PostgreSQL)
```bash
docker build --target dev -t oral-backend-dev:local ./backend
docker run --rm oral-backend-dev:local ruff check app alembic tests
# Against a PostgreSQL test instance:
# alembic upgrade head && alembic check && pytest
```

### Frontend
```bash
cd frontend
npm ci
npm run lint
npx tsc --noEmit
npm run build
```

### End-to-End (against running Docker Compose stack)
```bash
cd e2e
npm ci
npm run verify
```

## PR Guidelines

- Keep all capture UI inside `frontend/src/features/oral-capture/`.
- Keep mouth angle definitions synchronized between `frontend/src/features/oral-capture/config/mouthPoses.ts` and `backend/app/poses.py`.
- Add or update tests for every behavior change or bug fix.
- Never commit `.env` files, real patient photos, or local machine paths.
