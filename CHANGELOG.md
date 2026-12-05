# Violet — changelog (current)

## Web app (apps/web)
- The classic layout is the default on every page. The experimental Blendy-style layout has been removed because it overlapped page content.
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
