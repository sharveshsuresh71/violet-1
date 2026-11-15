# VIOLET — AI personal assistant + business receptionist (MVP)

**Web UI redesigned (Next.js 15 / React 19):** new design system, living Violet orb, ⌘K command palette, light/dark/system themes, mobile tab bar, redesigned chat, tasks, memory, voice, trust and settings screens. Same API; no backend changes.

Modular monolith: FastAPI API (`services/api`), Next.js web (`apps/web`), Expo starter (`apps/mobile`).
**Read "Known limitations" before relying on anything here.** This is a working MVP, not production-ready.

## Quick start (Docker)
```bash
cp .env.example .env        # set POSTGRES_PASSWORD; leave keys blank for demo mode
docker compose up --build   # web :3000, API :8000, local development docs :8000/docs (disabled in production)
```
## Local development (no Docker; SQLite dev fallback)
```bash
scripts/setup.sh && scripts/dev.sh      # then open http://localhost:3000
```
SQLite is a **dev-only** fallback; `APP_ENV=production` refuses to start on SQLite, a dev `SECRET_KEY`, or non-secure cookies.
Migrations: `cd services/api && alembic upgrade head` (Docker does this on API start).

## API keys (server-side `.env` only; never in web/mobile code)
| Variable | Enables | Without it |
|---|---|---|
| `GROQ_API_KEY`, `GROQ_MODEL` | Real replies via Groq Chat Completions API | Replies are labelled **DEMO MODE** |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `LLM_MODE`, `LLM_STRATEGY`, `LLM_PRIMARY` | Real replies via Google Gemini (OpenAI-compatible endpoint), alone or blended with Groq | Replies are labelled **DEMO MODE** if neither key is set |
| `FISH_API_KEY`, `FISH_MODEL`, `FISH_REFERENCE_ID` | Fish Audio TTS (`/voice/synthesize`) | HTTP 503 "not configured" |
| `STT_PROVIDER=openai` (+ `OPENAI_API_KEY`) | `/voice/transcribe` | HTTP 503 |
Users set a per-workspace voice reference/speed/format in the Voice screen.

## Tests
```bash
scripts/test.sh     # pytest (33) + web typecheck, vitest (3), next build
```
All provider tests use mocked HTTP. No real-provider test exists; none was run.

## What works (verified by automated tests unless noted)
Registration/login/logout (bcrypt, JWT in httpOnly cookie or Bearer, expiry), rate limiting on auth/voice (in-memory), personal + business workspaces with server-side membership checks and role levels (viewer/staff/admin/owner), cross-user and cross-workspace isolation (incl. prompt-content tests: personal memory never reaches business prompts and vice versa), conversations + persisted messages, demo mode, Groq Chat Completions adapter (mocked; legacy OpenAI adapter retained), chat commands `/task` and `/remember` (real local actions), tasks CRUD + filters, memory CRUD/search/export (personal only), business knowledge docs + contacts, human-handoff flag (AI stays silent afterwards), approvals + audit log, usage records, retention setting + purge job, Fish Audio adapter (mocked), STT adapter with upload validation (mocked), voice profile, Alembic migration (verified up/down on SQLite), dashboard UI (typechecks, builds; smoke-tested API only, UI not exercised in a browser).

## Needs external credentials / accounts
Groq key, Fish Audio key + voice reference ID, optional OpenAI STT key, telephony accounts (not implemented at all).

## Known limitations (honest list)
- **Not verified in this environment:** PostgreSQL, Docker/Compose, CI workflow, Expo app, real Groq/Fish/STT calls, or browser behaviour of the UI. The current revision received static Python syntax checks; full automated tests and frontend build still need to run in an environment with dependencies/network access. Fish Audio request shape follows its documented REST contract from my knowledge; verify against current docs before relying on it.
- **Not implemented:** real-time voice gateway/streaming/interruption (`services/voice-gateway` is a placeholder), telephony adapters (contract only), calendar, email, contacts relationship timeline, analytics page, automations, multi-agent specialists, image/document understanding, appointment-request workflow beyond free-text + handoff, in-app voice recording UI, Anthropic/Gemini adapters, Redis (rate limits are per-process; no job queue), recording consent flow (only a setting flag).
- Nav items for these are shown **disabled and labelled "planned"**.
- Approvals record decisions only; **no executor performs the action**, and the API says so.
- Logout increments a per-user token version and revokes all existing browser/mobile sessions for that user. There is no per-device session revocation, refresh-token flow, email verification, password reset, MFA, or workspace invites (staff membership currently needs DB insertion; see tests).
- Memory is explicit/user-created only; no automatic extraction. Tamil/Hindi/code-switching is prompt-level only; accent/ASR quality is **untested**.
- No PII redaction of provider payloads; chat content and workspace memory/knowledge are sent to the configured provider (Groq) when it is enabled. Groq and Gemini are only combined when both keys are set and `LLM_MODE=blend` (default); `failover` retries the other provider after an error, while `race` and `synthesize` send each conversation to **both** providers. Set `LLM_MODE=groq` or `gemini` to guarantee a single provider. There is never a silent fallback to demo mode.
- Retention purge deletes messages only; export covers memory only; no full account deletion endpoint.

## Security
See [`SECURITY.md`](./SECURITY.md) for hardening included, remaining limitations, and the mandatory production checklist. Do not treat this MVP as security-certified.

## Deployment notes
See [`DEPLOY.md`](./DEPLOY.md) for the verified repository layout and separate Vercel + FastAPI + Neon deployment steps. Use PostgreSQL, HTTPS, `APP_ENV=production`, a strong `SECRET_KEY`, `COOKIE_SECURE=true`, and set `CORS_ORIGINS` to the real web origin. Before handling real customer data or calls, run the worker, move rate limiting to Redis, add monitoring/log shipping, and complete a privacy/telecom-law review per region.

## Husky companion (new)
- `apps/web/app/husky/` : a real-time realistic **3D husky** (dark cap, cream face, one blue + one brown eye) drawn by a WebGL signed-distance-field shader (no images, SVG, sprites or 3D library).
  Two forms that morph into each other: **Pup mode** and **Big dog mode**. Moods: idle, happy, thinking, sad, talk.
  It follows your pointer, blinks, wags and reacts to commands. Tap it to make it bounce.
- Dashboard (Home) is a command center: type "remind me to call Priya", "show my tasks", "done 1", "remember I prefer mornings",
  "open memory", "big dog mode". Unrecognised text goes to the AI assistant.
- Backend: `services/api/app/commands.py` (parser) + `routers/commands.py` (`POST /api/v1/commands`, workspace-scoped, audited, rate-limited).
- Security: API response headers + 12 MB body limit (`main.py`); CSP, HSTS, frame/sniff protections in `apps/web/next.config.js`.
  The CSP still allows inline scripts (Next bootstrap). A nonce-based CSP is the next hardening step.
- Status: the shader was render-tested in Chromium; the Python parser was run standalone. The full Next build and the API test
  suite (`services/api/tests/test_commands.py` added) could NOT be run where this was produced (no package installs). Run
  `scripts/test.sh` and `npm run build` once after `scripts/setup.sh`.
