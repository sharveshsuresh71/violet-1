# VIOLET free in-app calling

VIOLET Calls now supports **direct browser-to-browser audio calling** with the
browser's native WebRTC APIs. Users sign in to VIOLET, start a call, and share
the private invite link with another signed-in VIOLET user. No DotVoice,
Twilio, Exotel, telephone number, external calling website, paid telephony
account, or extra package is required.

- Microphone audio is sent directly between the two browsers after WebRTC
  connects; the VIOLET API only relays the small offer/answer/ICE messages.
- The caller can mute or end the call. The callee can join from the invite link
  or paste the call code into Calls.
- Calls are one-to-one audio. Both participants need VIOLET accounts and
  microphone permission.
- Public STUN servers help establish direct connections. Some networks require
  a TURN relay; see `BROWSER_CALLS_SETUP.md` for the production setup note.
- Signaling state is in API-process memory for up to one hour. Keep one API
  instance for this version. A deploy/restart ends active calls; use Redis
  signaling before running multiple API instances.
- The existing Jitsi group video meeting option remains available separately.

## Deploy

1. Deploy the API and web app from this version.
2. Serve the VIOLET site over HTTPS (localhost is also a secure context for dev).
3. Keep the existing session-cookie, authentication, and workspace setup.
4. Keep one API instance until signaling is moved to a shared store.
5. Test with two different VIOLET accounts on two devices/networks.

No database migration or new environment variable is required.
