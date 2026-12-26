# VIOLET toolkit integration

This upgrade uses the uploaded Voice Receptionist Toolkit as a source of additive
backend capabilities. The existing VIOLET UI, routes, styling, assets, database
schema, and provider integrations are preserved.

## Integrated capability

- Added duration-aware availability to `GET /api/v1/calendar/availability`.
- Existing calendar events in the selected workspace block overlapping slots.
- Adjacent appointments are allowed; each offered slot fits fully inside the
  requested opening window.
- The endpoint is read-only: it suggests times but does not book, send SMS, or
  claim that a booking is confirmed.
- Calendar event creation now rejects blank titles and end times not strictly
  later than start times.

Example:
`GET /api/v1/calendar/availability?day=2026-12-28&open_time=09:00&close_time=18:00&duration_minutes=30&slot_minutes=15`

Parameters: `day` is required; `open_time`/`close_time` default to 09:00/18:00;
`duration_minutes` accepts 5–480; `slot_minutes` accepts 5–240.
Times are local wall-clock values supplied by the caller.

## Toolkit source

The interval-overlap and free-slot approach is adapted from
`modules/aiva/lib/overlap.ts` and `modules/aiva/lib/slots.ts` in the uploaded
toolkit. See `THIRD_PARTY_NOTICES.md` for the MIT notice.

## Validation

Run from the repository root:
`cd services/api && python -m pytest -q`
Then run the existing web checks:
`cd apps/web && npm run typecheck && npm test && npm run build`

External calendar sync, booking persistence, SMS confirmations, telephony
streaming, and automatic reminders remain separate integrations.


## Free calls provider
Daily.co provisioning is replaced with Jitsi Meet. The existing Calls page and API route remain unchanged. See `FREE_CALLS_SETUP.md` for deployment and privacy limitations.
