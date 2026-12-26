# Violet — changelog (current)

## Web app (apps/web)
- Blendy layout is the default on every page: flat pastel background per section, a top bar with the sections, a large section name above each page, and previous/next arrows in a bottom row. Nothing is layered over the content. Switch to the classic layout from the top bar; switch back from the sidebar.
- Tasks: redesigned planner layout.
- Voice: two-column layout with status pills and a Try-it card.
- Tasks: summary strip, quick add, grouped by Overdue / Today / Upcoming / No date / Done, inline edit.
- Contacts: list, search, add, edit, delete, lead status.
- Analytics: open and done tasks, contacts by lead status, 30-day assistant and voice usage.
- Voice: two-column layout with status pills, settings card, and a Try-it card with a waveform.
- Sign-in only: the gasket part is shown in a 3D viewer that turns slowly and leans toward the cursor.
- Husky companion: synthesized barks, yips, whimpers and a play sound; realistic PBR fur material and warm lighting.
- Sign-in and session checks give up after 2 seconds, so the landing page shows quickly.
- Landing hero appears immediately; the 3D model loads in the background.
- Fixed: a hook placed after early returns caused React error #310 when loading.

## API (services/api)
- New: GET /api/v1/analytics.
- Providers: Anthropic is listed as not implemented.
- Tests: 56 pass. Configuration guards for production are covered.

## Deploy
- Vercel: Root Directory `apps/web`; set `API_URL` to the Render origin; redeploy after changing it.
- Render: Root Directory `services/api`; set `CORS_ORIGINS` to the exact Vercel HTTPS origin, comma-separated, no trailing slash.
- See DEPLOY.md for the full production checklist.

## Browser calling upgrade (2026-12-26)
- Added authenticated one-to-one browser audio calls using native WebRTC; media travels peer-to-peer after signaling.
- Added private invite links/codes, join flow, mute, end-call controls, remote audio playback, and short-lived server-side signaling.
- Kept the existing Jitsi group video meeting flow as a separate optional feature.
- No DotVoice, carrier API, external phone service, new npm dependency, or database migration is required.
- Added `BROWSER_CALLS_SETUP.md` with deployment, single-instance signaling, and TURN reliability notes.
