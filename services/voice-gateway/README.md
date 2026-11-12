# voice-gateway (NOT IMPLEMENTED)
Reserved for the real-time WebSocket/WebRTC voice gateway (streaming STT -> LLM -> streaming TTS, barge-in/interruption).
The MVP voice flow is request/response only: `POST /api/v1/voice/transcribe` and `POST /api/v1/voice/synthesize` on the API.
Nothing in this folder runs. Telephony adapters (Exotel/Twilio) are contract-only: see `services/api/app/providers/telephony.py`.
