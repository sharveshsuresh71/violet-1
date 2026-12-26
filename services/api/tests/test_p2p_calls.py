def test_create_private_browser_call(client, user_a):
    response = client.post("/api/v1/calls/p2p/rooms", headers=user_a)
    assert response.status_code == 200, response.text
    data = response.json()
    assert len(data["room_id"]) >= 30
    assert data["role"] == "caller"
    events = client.get(f"/api/v1/calls/p2p/{data['room_id']}/events", headers=user_a)
    assert events.status_code == 200
    assert events.json()["peer_connected"] is False


def test_call_room_rejects_signaling_before_peer_joins(client, user_a):
    created = client.post("/api/v1/calls/p2p/rooms", headers=user_a).json()
    response = client.post(
        f"/api/v1/calls/p2p/{created['room_id']}/signal",
        headers=user_a,
        json={"type": "offer", "payload": {"type": "offer", "sdp": "example"}},
    )
    assert response.status_code == 409


def test_call_room_rejects_unknown_room(client, user_a):
    response = client.get("/api/v1/calls/p2p/this-room-does-not-exist/events", headers=user_a)
    assert response.status_code == 404


def test_two_authenticated_users_can_exchange_signaling(client, user_a, user_b):
    room = client.post("/api/v1/calls/p2p/rooms", headers=user_a).json()["room_id"]
    joined = client.post("/api/v1/calls/p2p/join", headers=user_b, json={"room_id": room})
    assert joined.status_code == 200, joined.text
    sent = client.post(f"/api/v1/calls/p2p/{room}/signal", headers=user_a,
                       json={"type": "offer", "payload": {"type": "offer", "sdp": "test"}})
    assert sent.status_code == 200, sent.text
    events = client.get(f"/api/v1/calls/p2p/{room}/events?after=1", headers=user_b)
    assert events.status_code == 200
    assert any(e["type"] == "offer" for e in events.json()["events"])
