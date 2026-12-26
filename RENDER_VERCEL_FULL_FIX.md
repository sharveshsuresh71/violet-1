# VIOLET Render + Vercel deployment fix

## Root cause fixed
The Render logs supplied on 26 Dec still show Git commit `c03ce7c89f1effdef2e40172d78efe9a82517148` and the broken import inside `services/api/app/commands.py`. That is the old deployed source, not the corrected source from the previous archive.

The parser now lives in `app/command_parser.py`. All backend parser imports use that module. `app/commands.py` remains as a safe compatibility shim using `from .command_parser import ...`; it no longer imports `..commands`. A regression test covers both imports.

## Render settings
This repository includes `render.yaml`. For a manually configured Render web service use:
- Root Directory: `services/api`
- Build Command: `pip install -r requirements.txt`
- Start Command: `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health Check Path: `/health`

Set `DATABASE_URL` to your PostgreSQL connection string, `CORS_ORIGINS` to the exact deployed Vercel origin (for example `https://your-app.vercel.app`), `APP_ENV=production`, `AUTO_CREATE_TABLES=false`, `COOKIE_SECURE=true`. Generate a strong `SECRET_KEY`; do not use a development key. Keep existing production database URL and secrets; do not reset or delete the database.

## Vercel settings
The Next.js frontend is in `apps/web`. Set Vercel Root Directory to `apps/web`, and set `API_URL` to the Render API origin, e.g. `https://your-render-service.onrender.com` (no trailing slash). The frontend `next.config.js` uses `API_URL` for its `/api/v1` rewrite. Redeploy Vercel after changing it.

## IMPORTANT: deploy the new commit
Your supplied Render logs repeatedly check out the same old commit `c03ce7c...`. Merely downloading this ZIP does not update GitHub. Extract this archive, copy its contents over the local repository (including the updated `services/api` files and root `render.yaml`), then commit and push to `main`. In PowerShell from the local repository root:

```powershell
git status
git add -A
git commit -m "Fix VIOLET Render backend imports and deployment config"
git push origin main
```

After pushing, Render's next deploy must show a NEW commit hash, not `c03ce7c89f1effdef2e40172d78efe9a82517148`. If it still shows that hash, Render is not deploying the updated GitHub branch/repository.
