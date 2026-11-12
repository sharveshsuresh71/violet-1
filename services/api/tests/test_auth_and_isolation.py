import uuid
from app.security import create_token, hash_password, verify_password
from .conftest import auth_headers, register


def test_register_login_me(client):
    d = register(client)
    assert "password" not in str(d)
    r = client.post("/api/v1/auth/login", json={"email": "A@Example.com", "password": "correct-horse-1"})
    assert r.status_code == 200
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {r.json()['access_token']}"}).json()
    assert me["email"] == "a@example.com" and me["workspaces"][0]["kind"] == "personal"


def test_duplicate_and_bad_login(client):
    register(client)
    assert client.post("/api/v1/auth/register", json={"email": "a@example.com", "password": "correct-horse-1", "display_name": "x"}).status_code == 409
    assert client.post("/api/v1/auth/login", json={"email": "a@example.com", "password": "wrong-password"}).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": "nobody@example.com", "password": "wrong-password"}).status_code == 401


def test_password_hashing():
    h = hash_password("secret-pass-1")
    assert h != "secret-pass-1" and verify_password("secret-pass-1", h) and not verify_password("nope", h)
    assert not verify_password("x", None)


def test_malformed_input(client):
    assert client.post("/api/v1/auth/register", json={"email": "not-an-email", "password": "correct-horse-1", "display_name": "x"}).status_code == 422
    assert client.post("/api/v1/auth/register", json={"email": "a@b.co", "password": "short", "display_name": "x"}).status_code == 422
    assert client.post("/api/v1/auth/register", content="{bad json", headers={"content-type": "application/json"}).status_code == 422


def test_unauthenticated_and_invalid_tokens(client):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/tasks").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {create_token(str(uuid.uuid4()))}"}).status_code == 401  # unknown user


def test_token_expiration(client):
    d = register(client)
    expired = create_token(d["user"]["id"], minutes=-1)
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_cookie_session_and_logout(client):
    data = register(client)
    bearer = {"Authorization": f"Bearer {data['access_token']}"}
    assert client.get("/api/v1/auth/me").status_code == 200  # cookie set by register
    assert client.get("/api/v1/auth/me", headers=bearer).status_code == 200
    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401
    # Logout revokes already-issued bearer tokens too, not just the browser cookie.
    assert client.get("/api/v1/auth/me", headers=bearer).status_code == 401


def test_cross_origin_cookie_write_rejected(client):
    register(client)
    ws = client.get("/api/v1/workspaces").json()[0]["id"]
    r = client.post("/api/v1/tasks", json={"title": "x"}, headers={"X-Workspace-Id": ws, "Origin": "https://evil.example"})
    assert r.status_code == 403


def test_workspace_header_required_and_validated(client, user_a):
    h = {k: v for k, v in user_a.items() if k != "X-Workspace-Id"}
    assert client.get("/api/v1/tasks", headers=h).status_code == 400
    assert client.get("/api/v1/tasks", headers={**h, "X-Workspace-Id": "nope"}).status_code == 400


def test_cross_user_workspace_access_denied(client, user_a, user_b):
    # B uses A's workspace id with B's credentials
    forged = {**user_b, "X-Workspace-Id": user_a["X-Workspace-Id"]}
    assert client.get("/api/v1/tasks", headers=forged).status_code == 404
    assert client.post("/api/v1/tasks", json={"title": "x"}, headers=forged).status_code == 404
    assert client.get("/api/v1/conversations", headers=forged).status_code == 404
    assert client.get("/api/v1/memory", headers=forged).status_code == 404


def test_cross_user_resource_access_denied(client, user_a, user_b):
    t = client.post("/api/v1/tasks", json={"title": "secret"}, headers=user_a).json()
    assert client.patch(f"/api/v1/tasks/{t['id']}", json={"title": "pwn"}, headers=user_b).status_code == 404
    assert client.delete(f"/api/v1/tasks/{t['id']}", headers=user_b).status_code == 404
    c = client.post("/api/v1/conversations", json={}, headers=user_a).json()
    assert client.get(f"/api/v1/conversations/{c['id']}/messages", headers=user_b).status_code == 404
    m = client.post("/api/v1/memory", json={"content": "private"}, headers=user_a).json()
    assert client.delete(f"/api/v1/memory/{m['id']}", headers=user_b).status_code == 404
    assert client.get("/api/v1/tasks", headers=user_a).json()[0]["title"] == "secret"


def test_same_user_cross_workspace_isolation(client):
    personal = auth_headers(client, "a@example.com")
    ws = client.post("/api/v1/workspaces", json={"name": "Shop", "kind": "business"}, headers={"Authorization": personal["Authorization"]}).json()
    biz = {"Authorization": personal["Authorization"], "X-Workspace-Id": ws["id"]}
    client.post("/api/v1/memory", json={"content": "my passport city is Chennai"}, headers=personal)
    client.post("/api/v1/tasks", json={"title": "personal task"}, headers=personal)
    assert client.get("/api/v1/tasks", headers=biz).json() == []
    assert client.get("/api/v1/memory", headers=biz).status_code == 400  # memory is personal-only
    # task id from personal workspace is not reachable via business header
    tid = client.get("/api/v1/tasks", headers=personal).json()[0]["id"]
    assert client.delete(f"/api/v1/tasks/{tid}", headers=biz).status_code == 404


def test_business_prompt_never_contains_personal_memory_and_vice_versa(client):
    from app.providers.llm import LLMResult
    from app.providers.llm import get_llm
    from app.main import app
    seen = []

    class Spy:
        async def generate(self, system, messages):
            seen.append(system); return LLMResult("ok", "spy", "spy")
    app.dependency_overrides[get_llm] = lambda: Spy()
    personal = auth_headers(client, "a@example.com")
    tok = {"Authorization": personal["Authorization"]}
    biz_ws = client.post("/api/v1/workspaces", json={"name": "Shop", "kind": "business"}, headers=tok).json()
    biz = {**tok, "X-Workspace-Id": biz_ws["id"]}
    client.post("/api/v1/memory", json={"content": "PERSONAL-SECRET-123"}, headers=personal)
    client.post("/api/v1/knowledge", json={"title": "Hours", "content": "BUSINESS-HOURS-9-5"}, headers=biz)
    cb = client.post("/api/v1/conversations", json={}, headers=biz).json()
    client.post(f"/api/v1/conversations/{cb['id']}/messages", json={"content": "hi"}, headers=biz)
    cp = client.post("/api/v1/conversations", json={}, headers=personal).json()
    client.post(f"/api/v1/conversations/{cp['id']}/messages", json={"content": "hi"}, headers=personal)
    assert "PERSONAL-SECRET-123" not in seen[0] and "BUSINESS-HOURS-9-5" in seen[0]
    assert "PERSONAL-SECRET-123" in seen[1] and "BUSINESS-HOURS-9-5" not in seen[1]


def test_role_permissions(client):
    from app.db import SessionLocal
    from app.models import Membership
    owner = auth_headers(client, "a@example.com", "business")
    staff_h = auth_headers(client, "s@example.com")
    with SessionLocal() as db:
        from sqlalchemy import select
        from app.models import User
        uid = db.scalar(select(User).where(User.email == "s@example.com")).id
        db.add(Membership(user_id=uid, workspace_id=uuid.UUID(owner["X-Workspace-Id"]), role="staff")); db.commit()
    staff = {"Authorization": staff_h["Authorization"], "X-Workspace-Id": owner["X-Workspace-Id"]}
    assert client.post("/api/v1/tasks", json={"title": "ok"}, headers=staff).status_code == 201
    assert client.post("/api/v1/knowledge", json={"title": "t", "content": "c"}, headers=staff).status_code == 403
    assert client.get("/api/v1/audit", headers=staff).status_code == 403
    assert client.get("/api/v1/audit", headers=owner).status_code == 200


def test_secrets_not_exposed(client, user_a, monkeypatch):
    from app.config import get_settings
    s = get_settings()
    monkeypatch.setattr(s, "openai_api_key", "sk-SUPERSECRET"); monkeypatch.setattr(s, "fish_api_key", "fish-SUPERSECRET")
    for path in ("/api/v1/overview", "/api/v1/voice/profile", "/api/v1/auth/me", "/openapi.json"):
        body = client.get(path, headers=user_a).text
        assert "SUPERSECRET" not in body, path
