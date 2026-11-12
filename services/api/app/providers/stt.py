"""STT abstraction. OpenAI audio/transcriptions adapter, written to the documented multipart contract.
UNTESTED against the live API and untested on Tamil/Hindi/code-switched speech."""
import httpx
from ..config import Settings, get_settings

ALLOWED = {"audio/webm", "audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/m4a", "audio/x-m4a"}


class STTError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


class OpenAISTT:
    name = "openai"

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.s, self.transport = settings, transport

    async def transcribe(self, audio: bytes, filename: str, content_type: str, language: str | None) -> str:
        data = {"model": self.s.stt_model}
        if language:
            data["language"] = language
        try:
            async with httpx.AsyncClient(timeout=self.s.provider_timeout_seconds, transport=self.transport) as c:
                r = await c.post(f"{self.s.openai_base_url}/audio/transcriptions", data=data,
                                 files={"file": (filename, audio, content_type)},
                                 headers={"Authorization": f"Bearer {self.s.openai_api_key}"})
        except httpx.TimeoutException:
            raise STTError("Transcription timed out", 504)
        except httpx.HTTPError:
            raise STTError("Transcription provider unreachable", 502)
        if r.status_code >= 400:
            raise STTError(f"Transcription provider returned HTTP {r.status_code}", 502)
        return r.json().get("text", "")


def get_stt():
    s = get_settings()
    if s.stt_provider == "openai" and s.openai_api_key:
        return OpenAISTT(s)
    return None
