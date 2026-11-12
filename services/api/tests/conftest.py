import os, tempfile
_d = tempfile.mkdtemp()
os.environ.update(APP_ENV="test", DATABASE_URL=f"sqlite:///{_d}/test.db", SECRET_KEY="test-secret-key-test-secret-key-0000",
                  RATE_LIMIT_PER_MINUTE="100000", OPENAI_API_KEY="", FISH_API_KEY="", STT_PROVIDER="none")
import pytest
from fastapi.testclient import TestClient
from app.db import Base, engine
from app.main import app


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(engine); Base.metadata.create_all(engine)
    app.dependency_overrides.clear()
    yield
    app.dependency_overrides.clear()


@pytest.fixture
def client():
    return TestClient(app)


def register(client, email="a@example.com", pw="correct-horse-1", name="Alice"):
    r = client.post("/api/v1/auth/register", json={"email": email, "password": pw, "display_name": name})
    assert r.status_code == 201, r.text
    return r.json()


def auth_headers(client, email="a@example.com", ws_kind="personal"):
    """Returns headers for the user's workspace of the given kind (creating a business one if needed)."""
    data = register(client, email)
    h = {"Authorization": f"Bearer {data['access_token']}"}
    if ws_kind == "business":
        w = client.post("/api/v1/workspaces", json={"name": "Biz", "kind": "business"}, headers=h).json()
    else:
        w = client.get("/api/v1/workspaces", headers=h).json()[0]
    return {**h, "X-Workspace-Id": w["id"]}


@pytest.fixture
def user_a(client):
    return auth_headers(client, "a@example.com")


@pytest.fixture
def user_b(client):
    return auth_headers(client, "b@example.com")
