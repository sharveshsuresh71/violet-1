"""TTS abstraction. Fish Audio via REST synthesis only: NOT streaming."""
import httpx
from ..config import Settings, get_settings

CONTENT_TYPES = {"mp3": "audio/mpeg", "wav": "audio/wav", "opus": "audio/ogg"}


class TTSError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


class FishAudioTTS:
    name = "fish_audio"

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.s, self.transport = settings, transport

    @property
    def configured(self) -> bool:
        return bool(self.s.fish_api_key)

    async def synthesize(self, text: str, *, reference_id: str | None, fmt: str = "mp3",
                         speed: float = 1.0, model: str | None = None) -> tuple[bytes, str]:
        if not self.configured:
            raise TTSError("Fish Audio is not configured (FISH_API_KEY missing)", 503)
        if fmt not in CONTENT_TYPES:
            raise TTSError(f"Unsupported audio format: {fmt}", 422)
        body: dict = {"text": text, "format": fmt, "prosody": {"speed": speed}}
        ref = reference_id or self.s.fish_reference_id
        if ref:
            body["reference_id"] = ref
        headers = {"Authorization": f"Bearer {self.s.fish_api_key}", "model": model or self.s.fish_model}
        try:
            async with httpx.AsyncClient(timeout=self.s.provider_timeout_seconds, transport=self.transport) as c:
                r = await c.post(f"{self.s.fish_base_url}/v1/tts", json=body, headers=headers)
        except httpx.TimeoutException:
            raise TTSError("Fish Audio timed out", 504)
        except httpx.HTTPError:
            raise TTSError("Fish Audio unreachable", 502)
        if r.status_code >= 400:
            raise TTSError(f"Fish Audio returned HTTP {r.status_code}", 502)
        if not r.content:
            raise TTSError("Fish Audio returned empty audio", 502)
        return r.content, CONTENT_TYPES[fmt]


def get_tts() -> FishAudioTTS:
    return FishAudioTTS(get_settings())
