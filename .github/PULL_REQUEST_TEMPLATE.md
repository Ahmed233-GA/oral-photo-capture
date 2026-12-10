## Summary

Describe what changed and why in 1–3 sentences.

## Checklist

- [ ] Changes stay scoped to the task (no unrelated refactors)
- [ ] Backend checks pass (`ruff check`, `alembic check`, `pytest` against PostgreSQL)
- [ ] Frontend checks pass (`npm run lint`, `npx tsc --noEmit`, `npm run build`)
- [ ] `mouthPoses.ts` and `backend/app/poses.py` remain aligned (if poses changed)
- [ ] No `.env`, secrets, or real patient photos included
- [ ] Updated `README.md` or `docs/merge-guide.md` if setup or integration props changed
