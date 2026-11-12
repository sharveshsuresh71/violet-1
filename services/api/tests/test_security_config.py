import pytest
from pydantic import ValidationError

from app.config import Settings


def test_production_rejects_development_secrets_and_sqlite():
    s = Settings(
        app_env="production",
        secret_key="dev-insecure-change-me",
        database_url="sqlite:///./violet.db",
        cookie_secure=True,
        cors_origins="https://violet.example",
    )
    with pytest.raises(RuntimeError):
        s.validate_for_runtime()


def test_production_requires_secure_exact_origin_and_migrations():
    base = dict(
        app_env="production",
        secret_key="a" * 48,
        database_url="postgresql://user:pass@db.example/violet",
        cookie_secure=True,
        cors_origins="https://violet.example",
    )
    Settings(**base).validate_for_runtime()
    with pytest.raises(RuntimeError):
        Settings(**{**base, "cors_origins": "*"}).validate_for_runtime()
    with pytest.raises(RuntimeError):
        Settings(**{**base, "auto_create_tables": True}).validate_for_runtime()


def test_limits_must_be_positive():
    with pytest.raises(ValidationError):
        Settings(rate_limit_per_minute=0)
