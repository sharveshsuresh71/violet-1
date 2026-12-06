from functools import lru_cache
from urllib.parse import urlparse

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "development"  # development | test | production
    database_url: str = "sqlite:///./violet_dev.db"
    auto_create_tables: bool = False  # development convenience only; production uses Alembic
    secret_key: str = "dev-insecure-change-me"
    access_token_minutes: int = 720
    cookie_secure: bool = False
    cors_origins: str = "http://localhost:3000"
    rate_limit_per_minute: int = 20
    redis_url: str | None = None

    groq_api_key: str | None = None
    groq_model: str = "llama-3.3-70b-versatile"
    groq_base_url: str = "https://api.groq.com/openai/v1"

    # Google Gemini via its OpenAI-compatible Chat Completions endpoint (key from Google AI Studio).
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.8-flash"
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai"
    gemini_reasoning_effort: str = "low"  # none | minimal | low | medium | high ("" = model default)

    # How the reasoning providers are combined. With both keys set and LLM_MODE=blend (the default),
    # Groq and Gemini work together; with LLM_MODE=groq|gemini only that provider is ever used.
    llm_mode: str = "blend"  # blend | groq | gemini
    llm_strategy: str = "failover"  # failover | race | synthesize
    llm_primary: str = "groq"  # which provider goes first / is preferred: groq | gemini

    openai_api_key: str | None = None
    openai_model: str = "gpt-4.1-mini"
    openai_base_url: str = "https://api.openai.com/v1"
    provider_timeout_seconds: float = 30.0

    fish_api_key: str | None = None
    daily_api_key: str | None = None      # Daily.co REST key, server-side only; creates call rooms
    fish_base_url: str = "https://api.fish.audio"
    fish_model: str = "s1"
    fish_reference_id: str | None = None

    stt_provider: str = "none"  # none | openai
    stt_model: str = "gpt-4o-mini-transcribe"
    max_audio_bytes: int = 10 * 1024 * 1024

    @field_validator("app_env")
    @classmethod
    def _app_env(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in {"development", "test", "production"}:
            raise ValueError("APP_ENV must be development, test, or production")
        return value

    @field_validator("database_url")
    @classmethod
    def _normalise_db_url(cls, v: str) -> str:
        # Hosts like Render/Heroku give postgres:// or postgresql://; SQLAlchemy needs psycopg3.
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    @field_validator("rate_limit_per_minute", "access_token_minutes", "max_audio_bytes")
    @classmethod
    def _positive_limits(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("security and resource limits must be positive")
        return value

    @field_validator("llm_mode", "llm_strategy", "llm_primary", "gemini_reasoning_effort")
    @classmethod
    def _lower(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("llm_mode")
    @classmethod
    def _llm_mode(cls, value: str) -> str:
        if value not in {"blend", "groq", "gemini"}:
            raise ValueError("LLM_MODE must be blend, groq, or gemini")
        return value

    @field_validator("llm_strategy")
    @classmethod
    def _llm_strategy(cls, value: str) -> str:
        if value not in {"failover", "race", "synthesize"}:
            raise ValueError("LLM_STRATEGY must be failover, race, or synthesize")
        return value

    @field_validator("llm_primary")
    @classmethod
    def _llm_primary(cls, value: str) -> str:
        if value not in {"groq", "gemini"}:
            raise ValueError("LLM_PRIMARY must be groq or gemini")
        return value

    @field_validator("gemini_reasoning_effort")
    @classmethod
    def _effort(cls, value: str) -> str:
        if value not in {"", "none", "minimal", "low", "medium", "high"}:
            raise ValueError("GEMINI_REASONING_EFFORT must be none, minimal, low, medium, high, or empty")
        return value

    @field_validator("provider_timeout_seconds")
    @classmethod
    def _positive_timeout(cls, value: float) -> float:
        if not 1 <= value <= 180:
            raise ValueError("PROVIDER_TIMEOUT_SECONDS must be between 1 and 180")
        return value

    def validate_for_runtime(self) -> None:
        if self.app_env == "production":
            if self.secret_key.startswith("dev-") or len(self.secret_key) < 32:
                raise RuntimeError("SECRET_KEY must be a strong, non-development value in production")
            if self.database_url.startswith("sqlite"):
                raise RuntimeError("SQLite is not allowed in production; use PostgreSQL")
            if not self.cookie_secure:
                raise RuntimeError("COOKIE_SECURE must be true in production (HTTPS)")
            if self.auto_create_tables:
                raise RuntimeError("AUTO_CREATE_TABLES must be false in production; use Alembic migrations")
            if not self.origins:
                raise RuntimeError("CORS_ORIGINS must contain the exact frontend HTTPS origin")
            for origin in self.origins:
                parsed = urlparse(origin)
                if parsed.scheme != "https" or not parsed.netloc or parsed.path or parsed.query or parsed.fragment:
                    raise RuntimeError("Every production CORS_ORIGINS entry must be an HTTPS origin without a path")
                if parsed.username or parsed.password or "*" in origin:
                    raise RuntimeError("Wildcard or credential-bearing CORS origins are not allowed")

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
