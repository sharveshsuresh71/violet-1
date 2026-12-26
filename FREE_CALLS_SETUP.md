# VIOLET free calls provider

VIOLET Calls now uses **Jitsi Meet** instead of Daily.co by default.

- No Daily.co account, paid plan, or `DAILY_API_KEY` is required.
- The existing Calls screen and `/api/v1/calls/room` request are preserved.
- The API returns an unguessable `https://meet.jit.si/...` room URL.
- The current Calls UI embeds the URL and keeps its invite-link copy action.
- Optional: set `JITSI_BASE_URL=https://your-jitsi-host.example` to use your
  own Jitsi deployment. Only a plain HTTPS origin is accepted.

## Deployment

1. Deploy this API version.
2. Redeploy the web app so its Content Security Policy permits `meet.jit.si`.
3. Remove the old `DAILY_API_KEY` environment variable.
4. No new environment variable is required for public hosted Jitsi.

## Free-service limitations

The public `meet.jit.si` service is operated by Jitsi, not VIOLET. Service
availability, policies, and limits can change. Anyone with the invite link may
be able to join, so do not use public rooms for sensitive calls. This integration
does not guarantee two-hour expiry, recording, or uptime. For stronger privacy
and control, self-host Jitsi.
