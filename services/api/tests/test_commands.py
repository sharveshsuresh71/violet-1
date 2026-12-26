from app.command_parser import parse


def test_parse_natural_and_slash():
    assert parse("remind me to call Priya").arg == "call Priya"
    assert parse("/task buy milk").name == "task"
    assert parse("remember I prefer mornings").name == "remember"
    assert parse("show my tasks").name == "list"
    assert parse("done 2").arg == "2"
    assert parse("big dog mode").arg == "big"
    assert parse("open tasks").arg == "tasks"


def test_parse_unknown_goes_to_assistant():
    assert parse("open the pod bay doors") is None
    assert parse("hello there") is None
    assert parse("/task") is None


def test_command_endpoint_creates_and_completes(client, user_a):
    r = client.post("/api/v1/commands", json={"text": "remind me to call Priya"}, headers=user_a)
    assert r.status_code == 200 and r.json()["handled"] and r.json()["mood"] == "happy"
    assert client.get("/api/v1/tasks", headers=user_a).json()[0]["title"] == "call Priya"
    assert "call Priya" in client.post("/api/v1/commands", json={"text": "show tasks"}, headers=user_a).json()["reply"]
    r = client.post("/api/v1/commands", json={"text": "done 1"}, headers=user_a)
    assert r.json()["reply"].startswith("Done")
    assert client.get("/api/v1/tasks?status=open", headers=user_a).json() == []


def test_command_isolated_between_workspaces(client, user_a, user_b):
    client.post("/api/v1/commands", json={"text": "/task secret"}, headers=user_a)
    assert "secret" not in client.post("/api/v1/commands", json={"text": "show tasks"}, headers=user_b).json()["reply"]


def test_command_requires_auth_and_unknown_not_handled(client, user_a):
    client.cookies.clear()   # the shared test client may still hold a login from earlier tests
    assert client.post("/api/v1/commands", json={"text": "help"}).status_code == 401
    assert client.post("/api/v1/commands", json={"text": "what is the weather"}, headers=user_a).json()["handled"] is False


def test_security_headers_present(client):
    h = client.get("/health").headers
    assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY"


def test_command_parser_imports_without_package_parent_error():
    from app.commands import parse as compatibility_parse
    from app.command_parser import parse as parser_parse
    assert compatibility_parse("show tasks") == parser_parse("show tasks")
