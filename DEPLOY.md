# VIOLET deployment guide

This repository contains a Next.js website and a separate FastAPI service. The Neon database is PostgreSQL; it is not the API host.

## Repository layout

```text
VIOLET/
├── apps/web/          # Next.js website (deploy this folder to Vercel)
├── apps/mobile/       # Expo starter; not part of the web deployment
├── services/api/      # FastAPI backend (Dockerfile is inside this folder)
├── services/worker/   # Background worker code
├── services/voice-gateway/ # Placeholder / future service
├── packages/
├── scripts/
└── DEPLOY.md
```

**Important:** upload the contents of this repository to the GitHub repository root. Do not upload an extra enclosing `VIOLET/VIOLET` directory. At the GitHub repository root, you should see `apps`, `services`, `packages`, `scripts`, and `README.md`.

## 1. Create the PostgreSQL database (Neon)

1. Create a PostgreSQL project in [Neon](https://neon.com/).
2. Open **Connect** and copy the pooled connection string for the application.
3. Keep the connection string private. It belongs only in the backend environment variables, never in Vercel's public browser variables or source control.
4. The backend normalizes `postgresql://` to the psycopg SQLAlchemy driver. Keep Neon's SSL query parameters intact.

## 2. Deploy the API (separate from Vercel)

The backend is a Dockerized FastAPI service. Choose a host that supports Docker containers and confirm its current free-plan, sleep, outbound-network, and persistent-storage rules before deploying; free tiers and availability change and are not guaranteed by this repository.

Configure the service using:

| Setting | Value |
|---|---|
| Build method | Dockerfile |
| Dockerfile | `services/api/Dockerfile` |
| Build context / root directory | `services/api` |
| Port | `8000` |
| Health check | `/health` |

Set these backend environment variables:

| Variable | Value |
|---|---|
| `APP_ENV` | `production` |
| `DATABASE_URL` | Neon connection string |
| `SECRET_KEY` | Random secret of at least 32 characters; use a longer generated value |
| `COOKIE_SECURE` | `true` |
| `CORS_ORIGINS` | Add the exact Vercel origin after the frontend is created, e.g. `https://your-project.vercel.app` |
| `GROQ_API_KEY` | Optional; leave unset for demo mode |
| `GEMINI_API_KEY` | Optional; Google AI Studio key. With both Groq and Gemini keys set, they are blended (see `LLM_STRATEGY`) |
| `GEMINI_MODEL` | Optional; default `gemini-3.8-flash` (check Google's current model list) |
| `LLM_MODE` / `LLM_STRATEGY` / `LLM_PRIMARY` | Optional; `blend`\|`groq`\|`gemini` / `failover`\|`race`\|`synthesize` / `groq`\|`gemini` |
| `FISH_API_KEY` | Optional; required for Fish Audio TTS |

Generate a secret locally with Python:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

The container runs `alembic upgrade head` before starting Uvicorn. Once deployed, verify `https://YOUR-API-HOST/health` returns `{"status":"ok"}`. Copy the API origin only (no trailing `/api/v1`) for the next step.

## 3. Deploy the website (Vercel)

1. Import the same GitHub repository into [Vercel](https://vercel.com/).
2. In **Project Settings → Build and Deployment**, set:
   - **Framework Preset:** Next.js
   - **Root Directory:** `apps/web`
   - **Build Command:** `npm run build` (or the detected default)
   - **Install Command:** default (`npm install` / lockfile detection)
   - **Output Directory:** leave the Next.js default; do not set `out` or `.next` manually.
3. Add this environment variable for **Production** (and Preview too if you deploy previews):

   | Name | Value |
   |---|---|
   | `API_URL` | `https://YOUR-API-HOST` |

   `API_URL` is server-side configuration used by `apps/web/next.config.js` to proxy `/api/v1/*` to the FastAPI service. Do not add `NEXT_PUBLIC_` to this secret-free base URL setting; the app uses a same-origin proxy so the session cookie remains same-origin.
4. Deploy. The resulting Vercel origin is your frontend URL.

## 4. Finish the connection

1. Return to the backend host's environment settings.
2. Set `CORS_ORIGINS` to the exact Vercel origin, including `https://` and with no path, e.g. `https://your-project.vercel.app`.
3. Redeploy/restart the backend so the setting is applied.
4. In Vercel, confirm `API_URL` is the backend origin, then redeploy if you changed it.

## 5. Verify

- `https://YOUR-API-HOST/health` returns `{"status":"ok"}`.
- The Vercel homepage loads without a Vercel 404.
- Browser requests to `/api/v1/...` are proxied to the backend.
- Registration/login work and the browser receives the secure session cookie over HTTPS.
- Data remains after backend restarts (Neon is the persistent database).

If Vercel says `NEXT_NO_VERSION`, its Root Directory is not pointing at the folder containing `package.json`. For this repository, that folder is **`apps/web`** when the repository root contains `apps/` directly.

If the website loads but API requests fail, check the backend health URL, `API_URL`, `CORS_ORIGINS`, backend logs, and Neon connection string. A healthy frontend deployment does not mean the separate backend has been deployed.

## Local development

From the repository root:

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD in .env, then:
docker compose up --build
```

Open `http://localhost:3000`; API docs are at `http://localhost:8000/docs`.

For production, do not use the development `.env.example` values. Use unique secrets and managed PostgreSQL. The app is an MVP; review `README.md`'s Known limitations before using it with real customer data.

## Sign-in shows "Request failed (502)" or hangs on create account

A 502 from `/api/v1/*` means the web app's proxy could not reach the API. Check these in order:

| Check | Fix |
|---|---|
| `API_URL` is unset on the web host | Set it to the API origin (e.g. `https://violet-api.onrender.com`) and redeploy. Without it the proxy targets `localhost:8000`. The build log prints a warning when this is missing. |
| The API host is asleep (free tier) | Open `https://YOUR-API-HOST/health` once, wait about a minute, then retry. The sign-in form now says so after 4 seconds. |
| `CORS_ORIGINS` or `COOKIE_SECURE` wrong | Set `CORS_ORIGINS` to the exact HTTPS web origin and `COOKIE_SECURE=true`. |
| Requests stop after 20 seconds | The client now aborts after 20 s and shows a clear message instead of waiting forever. |

## Login says "Violet's server can't be reached (no answer)"

"No answer" means the browser could not get any response through `/api/health`. The web app is fine. Its proxy cannot reach the API:
1. `API_URL` on the web host is missing or wrong. Set it to the API origin only, e.g. `https://your-api.onrender.com`. `API_URL` is read when the web app is **built**, so after changing it you must redeploy the web host (Vercel: Deployments → Redeploy, or push a commit). Changing the variable alone does nothing.
2. The API host is asleep (free tiers). Open `https://YOUR-API/health` once and wait about a minute. The login page keeps retrying for about two minutes.
3. The API is not running. Check its deploy logs; in production it refuses to start unless SECRET_KEY, COOKIE_SECURE=true, CORS_ORIGINS and a PostgreSQL DATABASE_URL are all set.

Verified locally: with the API running and `API_URL` pointing at it, register returns 201, login returns 200, and a wrong password returns 401.

## Why sign-in showed "no answer" (fixed in 0.3.2)
The sign-in page gave up after 10 seconds. A sleeping free API host needs about a minute to wake, so the page reported "no answer" before the API was ready. The page now waits up to 75 seconds per check and retries. If it still fails, open `https://YOUR-API-HOST/health` in a browser. If that page does not show `{"status":"ok"}`, the API is not running. Check its deploy logs; production refuses to start unless `APP_ENV=production`, a 32+ character `SECRET_KEY`, a PostgreSQL `DATABASE_URL`, `COOKIE_SECURE=true`, `AUTO_CREATE_TABLES=false`, and an HTTPS `CORS_ORIGINS` are all set.
