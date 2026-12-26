import pytest
from fastapi import HTTPException
from app.routers.calls import _jitsi_base_url, DEFAULT_JITSI_BASE_URL

def test_jitsi_defaults_to_free_hosted_service(monkeypatch):
    monkeypatch.delenv("JITSI_BASE_URL", raising=False)
    assert _jitsi_base_url() == DEFAULT_JITSI_BASE_URL

def test_jitsi_allows_custom_https_origin(monkeypatch):
    monkeypatch.setenv("JITSI_BASE_URL", "https://video.example.com/")
    assert _jitsi_base_url() == "https://video.example.com"

@pytest.mark.parametrize("value", [
    "http://meet.jit.si", "https://example.com/path",
    "https://user:pass@example.com", "https://example.com?redirect=bad",
])
def test_jitsi_rejects_unsafe_urls(monkeypatch, value):
    monkeypatch.setenv("JITSI_BASE_URL", value)
    with pytest.raises(HTTPException):
        _jitsi_base_url()
