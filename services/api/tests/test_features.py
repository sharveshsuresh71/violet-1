import json
import asyncio
from datetime import datetime, timedelta, timezone
import httpx
import pytest
from app.config import Settings, get_settings
from app.main import app
from app.providers.llm import GroqProvider, OpenAIProvider, ProviderError, get_llm
from app.providers.tts import FishAudioTTS, TTSError, get_tts
from .conftest import auth_headers


def run(coro):
    return asyncio.run(coro)


def S(**kw):
    return Settings(_env_file=None, **kw)


# ---- conversations ----
def test_conversation_persistence_demo_mode(client, user_a):
    c = client.post("/api/v1/conversations", json={}, headers=user_a).json()
    r = client.post(f"/api/v1/conversations/{c['id']}/messages", json={"content": "Hello Violet"}, headers=user_a)
    assert r.status_code == 201
    a = r.json()["assistant_message"]
    assert a["is_demo"] is True and "DEMO MODE" in a["content"]
    msgs = client.get(f"/api/v1/conversations/{c['id']}/messages", headers=user_a).json()
    assert [m["role"] for m in msgs] == ["user", "assistant"]
    assert client.get("/api/v1/conversations", headers=user_a).json()[0]["title"] == "Hello Violet"


def test_message_validation(client, user_a):
    c = client.post("/api/v1/conversations", json={}, headers=user_a).json()
    assert client.post(f"/api/v1/conversations/{c['id']}/messages", json={"content": ""}, headers=user_a).status_code == 422
    assert client.post(f"/api/v1/conversations/{c['id']}/messages", json={"content": "x" * 9000}, headers=user_a).status_code == 422
    assert client.post("/api/v1/conversations/not-a-uuid/messages", json={"content": "x"}, headers=user_a).status_code == 422


def test_chat_commands_are_real_actions(client, user_a):
    c = client.post("/api/v1/conversations", json={}, headers=user_a).json()
    client.post(f"/api/v1/conversations/{c['id']}/messages", json={"content": "/task Buy milk"}, headers=user_a)
    client.post(f"/api/v1/conversations/{c['id']}/messages", json={"content": "/remember I prefer Tamil replies"}, headers=user_a)
    assert client.get("/api/v1/tasks", headers=user_a).json()[0]["title"] == "Buy milk"
    assert client.get("/api/v1/memory", headers=user_a).json()[0]["content"] == "I prefer Tamil replies"


def test_ai_provider_error_keeps_user_message_no_fake_reply(client, user_a):
    class Boom:
        async def generate(self, system, messages):
            raise ProviderError("AI provider timed out", 504)
    app.dependency_overrides[get_llm] = lambda: Boom()
    c = client.post("/api/v1/conversations", json={}, headers=user_a).json()
    r = client.post(f"/api/v1/conversations/{c['id']}/messages", json={"content": "hi"}, headers=user_a)
    assert r.status_code == 504
    assert [m["role"] for m in client.get(f"/api/v1/conversations/{c['id']}/messages", headers=user_a).json()] == ["user"]


def test_groq_adapter_success_and_errors():
    seen = {}

    def handler(req: httpx.Request):
        seen["auth"] = req.headers["authorization"]
        seen["url"] = str(req.url)
        seen["body"] = req.read().decode()
        return httpx.Response(200, json={
            "model": "llama-3.3-70b-versatile",
            "choices": [{"message": {"content": "Hello from Groq"}}],
            "usage": {"prompt_tokens": 7, "completion_tokens": 4},
        })

    settings = S(groq_api_key="gsk-test")
    result = run(GroqProvider(settings, httpx.MockTransport(handler)).generate(
        "You are Violet", [{"role": "user", "content": "hello"}]
    ))
    assert result.text == "Hello from Groq"
    assert result.provider == "groq" and result.output_tokens == 4
    assert seen["url"].endswith("/chat/completions")
    assert seen["auth"] == "Bearer gsk-test"
    assert json.loads(seen["body"])["messages"][0]["role"] == "system"

    for status in (401, 429, 500):
        provider = GroqProvider(
            settings,
            httpx.MockTransport(lambda req, code=status: httpx.Response(code, json={"error": "do-not-leak"})),
        )
        with pytest.raises(ProviderError) as error:
            run(provider.generate("system", [{"role": "user", "content": "private"}]))
        assert "do-not-leak" not in str(error.value)

    def timeout(req):
        raise httpx.ReadTimeout("slow")
    with pytest.raises(ProviderError) as error:
        run(GroqProvider(settings, httpx.MockTransport(timeout)).generate("s", []))
    assert error.value.status == 504


def test_groq_is_preferred_when_both_llm_keys_exist():
    from app.providers.llm import get_llm
    from unittest.mock import patch
    settings = S(groq_api_key="gsk-test", openai_api_key="sk-test")
    with patch("app.providers.llm.get_settings", return_value=settings):
        assert isinstance(get_llm(), GroqProvider)


def test_openai_adapter_success_and_errors():
    ok = {"model": "m", "output": [{"type": "message", "content": [{"type": "output_text", "text": "Hi there"}]}],
          "usage": {"input_tokens": 5, "output_tokens": 3}}
    seen = {}

    def handler(req: httpx.Request):
        seen["auth"] = req.headers["authorization"]; seen["url"] = str(req.url)
        return httpx.Response(200, json=ok)
    p = OpenAIProvider(S(openai_api_key="sk-test"), httpx.MockTransport(handler))
    res = run(p.generate("sys", [{"role": "user", "content": "hi"}]))
    assert res.text == "Hi there" and res.output_tokens == 3 and seen["url"].endswith("/responses") and seen["auth"] == "Bearer sk-test"
    for status in (401, 429, 500):
        p = OpenAIProvider(S(openai_api_key="k"), httpx.MockTransport(lambda r, s=status: httpx.Response(s, json={"error": "leak-me"})))
        with pytest.raises(ProviderError) as e:
            run(p.generate("s", [{"role": "user", "content": "x"}]))
        assert "leak-me" not in str(e.value)
    def timeout(req): raise httpx.ReadTimeout("slow")
    with pytest.raises(ProviderError) as e:
        run(OpenAIProvider(S(openai_api_key="k"), httpx.MockTransport(timeout)).generate("s", []))
    assert e.value.status == 504
    with pytest.raises(ProviderError):
        run(OpenAIProvider(S(openai_api_key="k"), httpx.MockTransport(lambda r: httpx.Response(200, json={"output": []}))).generate("s", []))


# ---- tasks ----
def test_task_crud_and_filters(client, user_a):
    due = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    t = client.post("/api/v1/tasks", json={"title": "Write report", "due_at": due}, headers=user_a).json()
    client.post("/api/v1/tasks", json={"title": "Other"}, headers=user_a)
    assert t["status"] == "open"
    done = client.patch(f"/api/v1/tasks/{t['id']}", json={"status": "done", "title": "Write final report"}, headers=user_a).json()
    assert done["status"] == "done" and done["title"] == "Write final report"
    assert [x["id"] for x in client.get("/api/v1/tasks?status=done", headers=user_a).json()] == [t["id"]]
    assert len(client.get("/api/v1/tasks?status=open", headers=user_a).json()) == 1
    assert client.patch(f"/api/v1/tasks/{t['id']}", json={"status": "bogus"}, headers=user_a).status_code == 422
    assert client.delete(f"/api/v1/tasks/{t['id']}", headers=user_a).status_code == 204
    assert client.delete(f"/api/v1/tasks/{t['id']}", headers=user_a).status_code == 404
    assert client.post("/api/v1/tasks", json={"title": ""}, headers=user_a).status_code == 422


# ---- memory ----
def test_memory_crud_search_export(client, user_a):
    m = client.post("/api/v1/memory", json={"category": "preference", "content": "Likes filter coffee"}, headers=user_a).json()
    client.post("/api/v1/memory", json={"content": "Sister is Priya"}, headers=user_a)
    assert len(client.get("/api/v1/memory?q=coffee", headers=user_a).json()) == 1
    assert client.patch(f"/api/v1/memory/{m['id']}", json={"content": "Likes tea"}, headers=user_a).json()["content"] == "Likes tea"
    assert len(client.get("/api/v1/memory/export", headers=user_a).json()["entries"]) == 2
    assert client.delete(f"/api/v1/memory/{m['id']}", headers=user_a).status_code == 204
    assert client.post("/api/v1/memory", json={"category": "nope", "content": "x"}, headers=user_a).status_code == 422


# ---- voice ----
def test_fish_audio_success_and_errors():
    seen = {}

    def handler(req: httpx.Request):
        seen.update(auth=req.headers["authorization"], model=req.headers["model"], body=req.read())
        return httpx.Response(200, content=b"ID3audio")
    tts = FishAudioTTS(S(fish_api_key="fk"), httpx.MockTransport(handler))
    audio, ct = run(tts.synthesize("Vanakkam", reference_id="ref1", fmt="mp3", speed=1.1))
    assert audio == b"ID3audio" and ct == "audio/mpeg" and seen["auth"] == "Bearer fk" and b"ref1" in seen["body"]
    with pytest.raises(TTSError) as e:
        run(FishAudioTTS(S(), None).synthesize("x", reference_id=None))
    assert e.value.status == 503
    with pytest.raises(TTSError):
        run(FishAudioTTS(S(fish_api_key="k"), httpx.MockTransport(lambda r: httpx.Response(402))).synthesize("x", reference_id=None))
    def timeout(req): raise httpx.ConnectTimeout("t")
    with pytest.raises(TTSError) as e:
        run(FishAudioTTS(S(fish_api_key="k"), httpx.MockTransport(timeout)).synthesize("x", reference_id=None))
    assert e.value.status == 504
    with pytest.raises(TTSError):
        run(FishAudioTTS(S(fish_api_key="k"), httpx.MockTransport(lambda r: httpx.Response(200, content=b""))).synthesize("x", reference_id=None))


def test_voice_endpoints(client, user_a):
    r = client.post("/api/v1/voice/synthesize", json={"text": "hello"}, headers=user_a)
    assert r.status_code == 503 and "not configured" in r.json()["detail"]
    app.dependency_overrides[get_tts] = lambda: FishAudioTTS(S(fish_api_key="k"), httpx.MockTransport(lambda r: httpx.Response(200, content=b"AUDIO")))
    r = client.post("/api/v1/voice/synthesize", json={"text": "hello"}, headers=user_a)
    assert r.status_code == 200 and r.content == b"AUDIO" and r.headers["content-type"] == "audio/mpeg"
    p = client.put("/api/v1/voice/profile", json={"reference_id": "abc", "speed": 1.2, "language": "ta-en", "audio_format": "wav"}, headers=user_a).json()
    assert p["reference_id"] == "abc" and p["streaming"] is False
    assert client.post("/api/v1/voice/synthesize", json={"text": "hi"}, headers=user_a).headers["content-type"] == "audio/wav"
    assert client.put("/api/v1/voice/profile", json={"speed": 9}, headers=user_a).status_code == 422
    assert client.post("/api/v1/voice/synthesize", json={"text": ""}, headers=user_a).status_code == 422


def test_transcribe_validation_and_unconfigured(client, user_a):
    f = lambda ct, data=b"abc": {"file": ("a.wav", data, ct)}
    assert client.post("/api/v1/voice/transcribe", files=f("text/plain"), headers=user_a).status_code == 415
    assert client.post("/api/v1/voice/transcribe", files=f("audio/wav", b""), headers=user_a).status_code == 422
    big = b"0" * (get_settings().max_audio_bytes + 10)
    assert client.post("/api/v1/voice/transcribe", files=f("audio/wav", big), headers=user_a).status_code == 413
    assert client.post("/api/v1/voice/transcribe", files=f("audio/wav"), data={"language": "xx"}, headers=user_a).status_code == 422
    assert client.post("/api/v1/voice/transcribe", files=f("audio/wav"), headers=user_a).status_code == 503


def test_transcribe_with_mock_provider(client, user_a):
    from app.providers.stt import OpenAISTT, get_stt
    stt = OpenAISTT(S(openai_api_key="k"), httpx.MockTransport(lambda r: httpx.Response(200, json={"text": "vanakkam"})))
    app.dependency_overrides[get_stt] = lambda: stt
    r = client.post("/api/v1/voice/transcribe", files={"file": ("a.webm", b"abc", "audio/webm")}, data={"language": "ta"}, headers=user_a)
    assert r.status_code == 200 and r.json()["text"] == "vanakkam"


# ---- business / approvals / trust ----
def test_business_knowledge_contacts_handoff(client):
    biz = auth_headers(client, "o@example.com", "business")
    d = client.post("/api/v1/knowledge", json={"title": "FAQ", "content": "We open at 9."}, headers=biz).json()
    assert client.put(f"/api/v1/knowledge/{d['id']}", json={"title": "FAQ", "content": "We open at 10."}, headers=biz).json()["content"].endswith("10.")
    c = client.post("/api/v1/contacts", json={"name": "Ravi", "lead_status": "new"}, headers=biz).json()
    assert client.patch(f"/api/v1/contacts/{c['id']}", json={"lead_status": "qualified"}, headers=biz).json()["lead_status"] == "qualified"
    assert client.post("/api/v1/contacts", json={"name": "x", "lead_status": "bogus"}, headers=biz).status_code == 422
    conv = client.post("/api/v1/conversations", json={}, headers=biz).json()
    assert client.post(f"/api/v1/conversations/{conv['id']}/handoff", headers=biz).json()["status"] == "handoff_requested"
    r = client.post(f"/api/v1/conversations/{conv['id']}/messages", json={"content": "hello?"}, headers=biz).json()
    assert r["assistant_message"] is None  # AI stays silent after handoff
    assert client.get("/api/v1/overview", headers=biz).json()["counts"]["handoffs"] == 1
    personal = auth_headers(client, "p@example.com")
    assert client.get("/api/v1/knowledge", headers=personal).status_code == 400
    assert client.post(f"/api/v1/conversations/{conv['id']}/handoff", headers=personal).status_code in (400, 404)


def test_approvals_flow_and_audit(client, user_a):
    a = client.post("/api/v1/approvals", json={"action_type": "email.send", "summary": "Send email to Bob"}, headers=user_a).json()
    assert a["status"] == "pending"
    assert client.get("/api/v1/overview", headers=user_a).json()["counts"]["pending_approvals"] == 1
    r = client.post(f"/api/v1/approvals/{a['id']}/approve", headers=user_a).json()
    assert r["status"] == "approved" and r["executed"] is False
    assert client.post(f"/api/v1/approvals/{a['id']}/reject", headers=user_a).status_code == 409
    b = client.post("/api/v1/approvals", json={"action_type": "pay", "summary": "pay"}, headers=user_a).json()
    assert client.post(f"/api/v1/approvals/{b['id']}/reject", headers=user_a).json()["status"] == "rejected"
    actions = [e["action"] for e in client.get("/api/v1/audit", headers=user_a).json()]
    assert "approval.approved" in actions and "approval.requested" in actions
    assert client.post("/api/v1/approvals", json={"action_type": "Bad Type!", "summary": "x"}, headers=user_a).status_code == 422


def test_cross_user_approval_denied(client, user_a, user_b):
    a = client.post("/api/v1/approvals", json={"action_type": "x", "summary": "s"}, headers=user_a).json()
    assert client.post(f"/api/v1/approvals/{a['id']}/approve", headers=user_b).status_code == 404
    assert client.post(f"/api/v1/approvals/{a['id']}/approve", headers={**user_b, "X-Workspace-Id": user_a["X-Workspace-Id"]}).status_code == 404


def test_overview_honest_provider_status(client, user_a):
    o = client.get("/api/v1/overview", headers=user_a).json()
    st = {(p["provider"], p["kind"]): p["status"] for p in o["providers"]}
    assert o["ai_mode"] == "demo" and st[("anthropic", "llm")] == "not_implemented" and st[("twilio", "telephony")] == "not_implemented"
    assert st[("openai", "llm")] == "not_configured" and st[("fish_audio", "tts")] == "not_configured"


def test_retention_purge_and_workspace_settings(client, user_a):
    from app.db import SessionLocal
    from app.jobs import purge_expired_messages
    from app.models import Message
    from sqlalchemy import select
    c = client.post("/api/v1/conversations", json={}, headers=user_a).json()
    client.post(f"/api/v1/conversations/{c['id']}/messages", json={"content": "old"}, headers=user_a)
    assert client.patch("/api/v1/workspaces/current/settings", json={"retention_days": 0}, headers=user_a).status_code == 422
    assert client.patch("/api/v1/workspaces/current/settings", json={"retention_days": 7}, headers=user_a).json()["retention_days"] == 7
    with SessionLocal() as db:
        for m in db.scalars(select(Message)):
            m.created_at = datetime.now(timezone.utc) - timedelta(days=30)
        db.commit()
        assert purge_expired_messages(db) == 2
    assert client.get(f"/api/v1/conversations/{c['id']}/messages", headers=user_a).json() == []


def test_production_config_guards():
    for kw in ({"app_env": "production"}, {"app_env": "production", "secret_key": "x" * 40, "database_url": "sqlite:///x.db", "cookie_secure": True},
               {"app_env": "production", "secret_key": "x" * 40, "database_url": "postgresql+psycopg://u:p@h/d", "cookie_secure": False}):
        with pytest.raises(RuntimeError):
            S(**kw).validate_for_runtime()
    S(app_env="production", secret_key="x" * 40, database_url="postgresql+psycopg://u:p@h/d", cookie_secure=True,
      cors_origins="https://violet.example", auto_create_tables=False).validate_for_runtime()


def test_rate_limit(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_limit_per_minute", 3)
    from app.security import _hits; _hits.clear()
    codes = [client.post("/api/v1/auth/login", json={"email": "a@b.co", "password": "whatever123"}).status_code for _ in range(5)]
    assert codes[:3] == [401] * 3 and codes[3:] == [429, 429]
