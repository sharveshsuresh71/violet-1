"""Reasoning provider abstraction. Groq is the primary live LLM adapter."""
from dataclasses import dataclass
import httpx
from ..config import Settings, get_settings


class ProviderError(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


@dataclass
class LLMResult:
    text: str
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    is_demo: bool = False


class DemoProvider:
    name, is_demo = "demo", True

    def __init__(self, settings: Settings | None = None):
        self.model = "demo"

    async def generate(self, system: str, messages: list[dict]) -> LLMResult:
        last = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        text = ("[DEMO MODE] No AI provider is configured, so this is a canned reply, not real AI reasoning. "
                f"I received {len(last)} characters. Set GROQ_API_KEY on the server to enable real replies.")
        return LLMResult(text, "demo", "demo", is_demo=True)


class GroqProvider:
    """Groq's OpenAI-compatible Chat Completions endpoint."""
    name, is_demo = "groq", False

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.s, self.transport, self.model = settings, transport, settings.groq_model

    async def generate(self, system: str, messages: list[dict]) -> LLMResult:
        conversation = [{"role": "system", "content": system}]
        conversation.extend(
            {"role": m["role"], "content": m["content"]}
            for m in messages if m.get("role") in ("user", "assistant")
        )
        body = {"model": self.model, "messages": conversation, "temperature": 0.6,
                "max_tokens": 2048, "stream": False}
        try:
            async with httpx.AsyncClient(timeout=self.s.provider_timeout_seconds, transport=self.transport) as c:
                r = await c.post(
                    f"{self.s.groq_base_url.rstrip('/')}/chat/completions",
                    json=body,
                    headers={"Authorization": f"Bearer {self.s.groq_api_key}"},
                )
        except httpx.TimeoutException:
            raise ProviderError("Groq AI request timed out", 504)
        except httpx.HTTPError:
            raise ProviderError("Groq AI service is unreachable", 502)
        if r.status_code >= 400:
            # Never forward upstream response bodies; they can contain sensitive request details.
            status = 400 if r.status_code in (400, 422) else 502
            raise ProviderError(f"Groq AI returned HTTP {r.status_code}", status)
        try:
            data = r.json()
            text = (data.get("choices") or [])[0].get("message", {}).get("content", "").strip()
        except (ValueError, IndexError, AttributeError, TypeError):
            text = ""
            data = {}
        if not text:
            raise ProviderError("Groq AI returned no text", 502)
        usage = data.get("usage") or {}
        return LLMResult(text, "groq", data.get("model", self.model),
                         usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0))


class OpenAIProvider:
    """Legacy OpenAI Responses adapter retained for compatibility; Groq is preferred."""
    name, is_demo = "openai", False

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.s, self.transport, self.model = settings, transport, settings.openai_model

    async def generate(self, system: str, messages: list[dict]) -> LLMResult:
        body = {"model": self.model, "instructions": system, "store": False,
                "input": [{"role": m["role"], "content": m["content"]} for m in messages]}
        try:
            async with httpx.AsyncClient(timeout=self.s.provider_timeout_seconds, transport=self.transport) as c:
                r = await c.post(f"{self.s.openai_base_url}/responses", json=body,
                                 headers={"Authorization": f"Bearer {self.s.openai_api_key}"})
        except httpx.TimeoutException:
            raise ProviderError("AI provider timed out", 504)
        except httpx.HTTPError:
            raise ProviderError("AI provider unreachable", 502)
        if r.status_code >= 400:
            raise ProviderError(f"AI provider returned HTTP {r.status_code}", 502 if r.status_code >= 500 else 400 if r.status_code != 401 else 502)
        data = r.json()
        parts = [c.get("text", "") for item in data.get("output", []) if item.get("type") == "message"
                 for c in item.get("content", []) if c.get("type") == "output_text"]
        text = "".join(parts).strip()
        if not text:
            raise ProviderError("AI provider returned no text", 502)
        u = data.get("usage") or {}
        return LLMResult(text, "openai", data.get("model", self.model), u.get("input_tokens", 0), u.get("output_tokens", 0))


def get_llm():
    s = get_settings()
    if s.groq_api_key:
        return GroqProvider(s)
    if s.openai_api_key:  # backward compatibility for existing deployments
        return OpenAIProvider(s)
    return DemoProvider(s)


def provider_status(s: Settings) -> list[dict]:
    return [
        {"provider": "groq", "kind": "llm", "status": "configured" if s.groq_api_key else "not_configured", "model": s.groq_model},
        {"provider": "openai", "kind": "llm", "status": "configured" if (not s.groq_api_key and s.openai_api_key) else "not_configured", "model": s.openai_model},
        {"provider": "fish_audio", "kind": "tts", "status": "configured" if s.fish_api_key else "not_configured", "model": s.fish_model},
        {"provider": "openai", "kind": "stt", "status": "configured" if (s.stt_provider == "openai" and s.openai_api_key) else "not_configured", "model": s.stt_model},
        {"provider": "exotel", "kind": "telephony", "status": "not_implemented"},
        {"provider": "twilio", "kind": "telephony", "status": "not_implemented"},
    ]
