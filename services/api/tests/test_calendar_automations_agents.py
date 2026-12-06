from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from app.jobs import is_due
from app.models import Automation

START = "2026-12-10T09:00:00+05:30"
END = "2026-12-10T10:00:00+05:30"


def test_calendar_create_list_and_delete(client, user_a):
    r = client.post("/api/v1/calendar", json={"title": "Dentist", "starts_at": START, "ends_at": END}, headers=user_a)
    assert r.status_code == 201, r.text
    eid = r.json()["id"]
    assert [e["title"] for e in client.get("/api/v1/calendar", headers=user_a).json()] == ["Dentist"]
    assert client.delete(f"/api/v1/calendar/{eid}", headers=user_a).status_code == 204
    assert client.get("/api/v1/calendar", headers=user_a).json() == []


def test_calendar_rejects_end_before_start(client, user_a):
    r = client.post("/api/v1/calendar", json={"title": "x", "starts_at": END, "ends_at": START}, headers=user_a)
    assert r.status_code == 422


def test_calendar_is_isolated_between_users(client, user_a, user_b):
    eid = client.post("/api/v1/calendar", json={"title": "Private", "starts_at": START}, headers=user_a).json()["id"]
    assert client.get("/api/v1/calendar", headers=user_b).json() == []
    assert client.delete(f"/api/v1/calendar/{eid}", headers=user_b).status_code == 404


def test_agents_create_list_delete(client, user_a):
    r = client.post("/api/v1/agents", json={"name": "Planner", "instructions": "Plan my week in short steps."}, headers=user_a)
    assert r.status_code == 201
    assert client.get("/api/v1/agents", headers=user_a).json()[0]["name"] == "Planner"
    assert client.delete(f"/api/v1/agents/{r.json()['id']}", headers=user_a).status_code == 204


def test_automation_rejects_unknown_timezone_and_empty_command(client, user_a):
    bad_tz = {"name": "Morning", "command": "show tasks", "tz": "Mars/Olympus", "hour": 8, "minute": 0}
    assert client.post("/api/v1/automations", json=bad_tz, headers=user_a).status_code == 422
    assert client.post("/api/v1/automations", json={**bad_tz, "tz": "Asia/Kolkata", "command": "  "}, headers=user_a).status_code == 422


def test_automation_run_now_uses_chat_command_path(client, user_a):
    client.post("/api/v1/tasks", json={"title": "Call Priya"}, headers=user_a)
    aid = client.post("/api/v1/automations", json={"name": "Morning list", "command": "show tasks", "tz": "Asia/Kolkata",
                                                  "hour": 8, "minute": 0}, headers=user_a).json()["id"]
    result = client.post(f"/api/v1/automations/{aid}/run", headers=user_a).json()["result"]
    assert "Call Priya" in result
    listed = client.get("/api/v1/automations", headers=user_a).json()[0]
    assert listed["last_run_at"] is not None and "Call Priya" in listed["last_result"]


def test_automation_pause_flag(client, user_a):
    aid = client.post("/api/v1/automations", json={"name": "x", "command": "help", "tz": "UTC", "hour": 1, "minute": 0},
                      headers=user_a).json()["id"]
    assert client.patch(f"/api/v1/automations/{aid}", json={"enabled": False}, headers=user_a).json()["enabled"] is False


def test_is_due_once_per_local_day():
    kolkata = ZoneInfo("Asia/Kolkata")
    a = Automation(tz="Asia/Kolkata", hour=8, minute=0, last_run_at=None)
    before = datetime(2026, 12, 10, 7, 59, tzinfo=kolkata)
    after = datetime(2026, 12, 10, 8, 5, tzinfo=kolkata)
    assert is_due(a, before.astimezone(timezone.utc)) is False
    assert is_due(a, after.astimezone(timezone.utc)) is True
    a.last_run_at = after.astimezone(timezone.utc)
    assert is_due(a, (after + timedelta(hours=2)).astimezone(timezone.utc)) is False
    assert is_due(a, (after + timedelta(days=1)).astimezone(timezone.utc)) is True
