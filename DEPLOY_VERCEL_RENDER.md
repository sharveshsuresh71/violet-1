# VIOLET deployment: Vercel frontend + Render API

This project keeps the existing UI and routes. Deploy the Next.js app and FastAPI API separately.

## 1. Render API service

In the Render Web Service settings use:

- **Root Directory:** `services/api`
- **Runtime:** Python
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`

Set these environment variables in Render (use your real values; do not commit secrets):

- `APP_ENV` = `production`
- `DATABASE_URL` = your PostgreSQL connection string (Render's internal database URL is preferred when the DB is in the same region)
- `SECRET_KEY` = a long random secret (at least 32 characters; do not use a `dev-` value)
- `COOKIE_SECURE` = `true`
- `AUTO_CREATE_TABLES` = `false`
- `CORS_ORIGINS` = `https://YOUR-VERCEL-DOMAIN.vercel.app`

Add your AI/voice provider keys only if you use those features (for example `GROQ_API_KEY`, `GEMINI_API_KEY`, `FISH_API_KEY`). Keep them in Render's Environment settings.

**Important:** the startup command assumes the Render Root Directory is `services/api`. If you leave Root Directory blank, the command and build paths must be adjusted; do not mix the two layouts.

## 2. Vercel frontend

In the Vercel project settings, set this server-side environment variable:

- `API_URL` = `https://YOUR-RENDER-SERVICE.onrender.com`

Use the Render service's origin only: no `/api`, no `/health`, and no trailing slash. The frontend's `next.config.js` already rewrites `/api/health` and `/api/v1/*` to this backend.

Do **not** use `NEXT_PUBLIC_API_URL` for this project. The checked-in Next.js configuration reads `API_URL`.

After changing environment variables, redeploy the Vercel project so the rewrite configuration is rebuilt.

## 3. Verify

Open:

- `https://YOUR-RENDER-SERVICE.onrender.com/health` — should return `{"status":"ok","service":"violet-api"}`.
- `https://YOUR-VERCEL-DOMAIN.vercel.app/api/health` — should return the same JSON through the Vercel rewrite.

If Render still fails, inspect the first Python traceback after the `uvicorn` command. The previous failure was an invalid relative import in `services/api/app/commands.py`; the corrected project file defines `HELP`, `Parsed`, and `parse` locally and does not import them from its parent package.

## Notes

- The API uses PostgreSQL in production; SQLite is intentionally rejected.
- Run Alembic migrations at startup as shown above. Do not enable automatic table creation in production.
- The frontend and backend are separate deployments. Deploying Vercel does not deploy the Render API.
