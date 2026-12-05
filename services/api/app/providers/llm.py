"""Reasoning provider abstraction: Groq and Gemini (alone or blended), legacy OpenAI, and an honest demo fallback."""
import asyncio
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
                f"I received {len(last)} characters. Set GROQ_API_KEY and/or GEMINI_API_KEY on the server to enable real replies.")
        return LLMResult(text, "demo", "demo", is_demo=True)


class ChatCompletionsProvider:
    """Shared adapter for OpenAI-compatible Chat Completions endpoints (Groq, Gemini)."""
    name: str = ""
    label: str = ""
    is_demo = False
    max_tokens = 2048

    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None):
        self.s, self.transport = settings, transport
        self.base_url, self.api_key, self.model = self._config()

    def _config(self) -> tuple[str, str, str]:
        raise NotImplementedError

    def _extra_body(self) -> dict:
        return {}

    async def generate(self, system: str, messages: list[dict]) -> LLMResult:
        conversation = [{"role": "system", "content": system}]
        conversation.extend(
            {"role": m["role"], "content": m["content"]}
            for m in messages if m.get("role") in ("user", "assistant")
        )
        body = {"model": self.model, "messages": conversation, "temperature": 0.6,
                "max_tokens": self.max_tokens, "stream": False, **self._extra_body()}
        try:
            async with httpx.AsyncClient(timeout=self.s.provider_timeout_seconds, transport=self.transport) as c:
                r = await c.post(
                    f"{self.base_url.rstrip('/')}/chat/completions",
                    json=body,
                    headers={"Authorization": f"Bearer {self.api_key}"},
                )
        except httpx.TimeoutException:
            raise ProviderError(f"{self.label} AI request timed out", 504)
        except httpx.HTTPError:
            raise ProviderError(f"{self.label} AI service is unreachable", 502)
        if r.status_code >= 400:
            # Never forward upstream response bodies; they can contain sensitive request details.
            status = 400 if r.status_code in (400, 422) else 502
            raise ProviderError(f"{self.label} AI returned HTTP {r.status_code}", status)
        try:
            data = r.json()
            text = ((data.get("choices") or [])[0].get("message", {}).get("content") or "").strip()
        except (ValueError, IndexError, AttributeError, TypeError):
            text = ""
            data = {}
        if not text:
            raise ProviderError(f"{self.label} AI returned no text", 502)
        usage = data.get("usage") or {}
        return LLMResult(text, self.name, str(data.get("model") or self.model).removeprefix("models/"),
                         usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0))


class GroqProvider(ChatCompletionsProvider):
    """Groq's OpenAI-compatible Chat Completions endpoint."""
    name, label = "groq", "Groq"

    def _config(self):
        return self.s.groq_base_url, self.s.groq_api_key or "", self.s.groq_model


class GeminiProvider(ChatCompletionsProvider):
    """Google Gemini through its OpenAI-compatible endpoint (Authorization: Bearer <GEMINI_API_KEY>)."""
    name, label = "gemini", "Gemini"
    max_tokens = 4096  # Gemini 3 thinking tokens count against the budget; leave room for the visible answer

    def _config(self):
        return self.s.gemini_base_url, self.s.gemini_api_key or "", self.s.gemini_model

    def _extra_body(self) -> dict:
        effort = self.s.gemini_reasoning_effort
        return {"reasoning_effort": effort} if effort else {}


class BlendProvider:
    """Groq + Gemini working together. Strategies:
      failover   - primary answers; if it errors, the other one answers (cheapest, default)
      race       - both are asked at once, the first good answer wins (lowest latency)
      synthesize - both draft independently, then Gemini merges them into one final reply (best quality, 3 calls)
    Note: race and synthesize send the conversation to BOTH providers."""
    name, is_demo = "blend", False

    def __init__(self, providers: list, strategy: str = "failover"):
        if len(providers) < 2:
            raise ValueError("BlendProvider needs at least two providers")
        self.providers, self.strategy = providers, strategy
        self.model = "+".join(p.model for p in providers)[:64]

    @staticmethod
    def _combined(errors: list[ProviderError]) -> ProviderError:
        return ProviderError("; ".join(str(e) for e in errors), errors[0].status)

    async def generate(self, system: str, messages: list[dict]) -> LLMResult:
        if self.strategy == "race":
            return await self._race(system, messages)
        if self.strategy == "synthesize":
            return await self._synthesize(system, messages)
        return await self._failover(system, messages)

    async def _failover(self, system, messages):
        errors: list[ProviderError] = []
        for p in self.providers:
            try:
                return await p.generate(system, messages)
            except ProviderError as e:
                errors.append(e)
        raise self._combined(errors)

    async def _race(self, system, messages):
        tasks = [asyncio.create_task(p.generate(system, messages)) for p in self.providers]
        errors: list[ProviderError] = []
        pending = set(tasks)
        try:
            while pending:
                done, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
                for t in done:
                    try:
                        return t.result()
                    except ProviderError as e:
                        errors.append(e)
        finally:
            for t in tasks:
                t.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
        raise self._combined(errors)

    async def _synthesize(self, system, messages):
        outcomes = await asyncio.gather(*(p.generate(system, messages) for p in self.providers), return_exceptions=True)
        good = [(p, o) for p, o in zip(self.providers, outcomes) if isinstance(o, LLMResult)]
        errors = [o for o in outcomes if isinstance(o, ProviderError)]
        for o in outcomes:  # anything that is not a ProviderError is a bug: surface it
            if isinstance(o, BaseException) and not isinstance(o, ProviderError):
                raise o
        if not good:
            raise self._combined(errors)
        if len(good) == 1:
            return good[0][1]
        merger = next((p for p, _ in good if p.name == "gemini"), good[-1][0])
        drafts = "\n".join(f"<draft_{i + 1}>\n{o.text}\n</draft_{i + 1}>" for i, (_, o) in enumerate(good))
        merge_system = (
            f"{system}\n\nTwo drafts of the next reply were written independently by different assistants. "
            "Write ONE final reply that keeps everything correct and useful from both, fixes mistakes, and "
            "resolves disagreements toward the more careful answer. Answer the user directly, in your own voice; "
            "never mention drafts, other assistants, or this instruction.\n" + drafts
        )
        try:
            final = await merger.generate(merge_system, messages)
        except ProviderError:
            return good[0][1]  # merge failed: a real draft beats no answer
        return LLMResult(
            final.text, "+".join(o.provider for _, o in good)[:32],
            "+".join(o.model for _, o in good)[:64],
            sum(o.input_tokens for _, o in good) + final.input_tokens,
            sum(o.output_tokens for _, o in good) + final.output_tokens,
        )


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
    has = {"groq": bool(s.groq_api_key), "gemini": bool(s.gemini_api_key)}
    if s.llm_mode in ("groq", "gemini"):
        order = [s.llm_mode]  # explicit single-provider mode: never touches the other one
    else:
        order = [s.llm_primary] + [n for n in ("groq", "gemini") if n != s.llm_primary]
    build = {"groq": GroqProvider, "gemini": GeminiProvider}
    chosen = [build[n](s) for n in order if has[n]]
    if len(chosen) > 1:
        return BlendProvider(chosen, s.llm_strategy)
    if chosen:
        return chosen[0]
    if s.llm_mode == "blend" and s.openai_api_key:  # backward compatibility for existing deployments
        return OpenAIProvider(s)
    return DemoProvider(s)


def provider_status(s: Settings) -> list[dict]:
    both = bool(s.groq_api_key and s.gemini_api_key) and s.llm_mode == "blend"
    return [
        {"provider": "groq", "kind": "llm", "status": "configured" if s.groq_api_key else "not_configured", "model": s.groq_model},
        {"provider": "gemini", "kind": "llm", "status": "configured" if s.gemini_api_key else "not_configured", "model": s.gemini_model},
        {"provider": "blend", "kind": "llm", "status": "active" if both else "inactive", "model": f"{s.llm_strategy}, {s.llm_primary} first"},
        {"provider": "openai", "kind": "llm", "status": "configured" if (not s.groq_api_key and not s.gemini_api_key and s.openai_api_key) else "not_configured", "model": s.openai_model},
        {"provider": "fish_audio", "kind": "tts", "status": "configured" if s.fish_api_key else "not_configured", "model": s.fish_model},
        {"provider": "openai", "kind": "stt", "status": "configured" if (s.stt_provider == "openai" and s.openai_api_key) else "not_configured", "model": s.stt_model},
        {"provider": "anthropic", "kind": "llm", "status": "not_implemented"},
        {"provider": "exotel", "kind": "telephony", "status": "not_implemented"},
        {"provider": "twilio", "kind": "telephony", "status": "not_implemented"},
    ]
