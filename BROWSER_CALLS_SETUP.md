# VIOLET browser-to-browser calls

VIOLET now includes private, one-to-one audio calls directly in the web app.
It uses the browser's native WebRTC APIs; no DotVoice, Twilio, Exotel, phone
number, paid telephony account, external calling site, or extra npm package is
required. Both people must be signed in to VIOLET and have microphone access.
They do not need to share a workspace: the private invite code authorizes the
second signed-in VIOLET user to join that one call.

## How it works

- The API creates a random, hard-to-guess invite code and relays WebRTC offer,
  answer, and ICE signaling messages over authenticated HTTPS requests.
- Once connected, call audio travels directly between the two browsers; audio
  is not uploaded to the VIOLET API.
- Calls are one-to-one audio. The existing Jitsi group video meeting option is
  retained separately in the Calls screen.
- Signaling rooms are held in API-process memory for up to one hour. Run a
  single API instance for this version; a restart or deploy ends active calls.
  Before using multiple API instances, move the signaling room store to Redis.

## Network compatibility

The client uses public Google STUN servers to discover direct network paths.
Some restrictive firewalls, symmetric NATs, and corporate networks require a
TURN relay. In those networks a call may fail to connect until a TURN server is
configured. TURN is not a phone carrier; it only relays encrypted browser media.
For production reliability, deploy a TURN service such as self-hosted coturn
and add its ICE server configuration to the `RTCPeerConnection` configuration
in `apps/web/app/views.tsx`. Do not commit TURN credentials to source control.

## Deploy

1. Deploy the API and web app from this version.
2. Keep the existing secure session-cookie and workspace authentication setup.
3. Ensure the VIOLET site is served over HTTPS; browsers require a secure
   context for microphone access (localhost is also allowed for development).
4. Keep one API instance while using the in-memory signaling store.
5. Test with two separate VIOLET accounts, preferably on two devices/networks.

No database migration or new environment variable is required. Existing Jitsi
meeting routes remain available and are not used for the new browser audio call.
