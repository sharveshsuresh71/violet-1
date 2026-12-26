"""In-app browser calling (WebRTC) plus the existing optional Jitsi meeting rooms.

Signaling is intentionally short-lived and in-memory: audio travels peer-to-peer
between browsers after negotiation. Run one API instance for this MVP; use Redis
for signaling state before scaling the API horizontally.
"""
import json
import os
import secrets
import time
from threading import RLock
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from ..deps import Ctx, reader, writer
from ..security import rate_limit

router = APIRouter(prefix="/calls", tags=["calls"])
DEFAULT_JITSI_BASE_URL = "https://meet.jit.si"
ROOM_TTL_SECONDS = 60 * 60
_MAX_EVENTS = 256
_rooms: dict[str, dict] = {}
_rooms_lock = RLock()


def _jitsi_base_url() -> str:
    raw = os.getenv("JITSI_BASE_URL", DEFAULT_JITSI_BASE_URL).strip().rstrip("/")
    parsed = urlparse(raw)
    if parsed.scheme != "https" or not parsed.netloc or parsed.path not in ("", "/"):
        raise HTTPException(503, "JITSI_BASE_URL must be an HTTPS origin")
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise HTTPException(503, "JITSI_BASE_URL must be a plain HTTPS origin")
    return raw


def _room_or_404(room_id: str, allow_ended: bool = False) -> dict:
    room = _rooms.get(room_id)
    if not room or room["expires_at"] < time.time() or (room["ended"] and not allow_ended):
        _rooms.pop(room_id, None)
        raise HTTPException(404, "Call room not found or expired")
    return room


def _event(room: dict, kind: str, sender: str, payload: dict | None = None) -> None:
    room["seq"] += 1
    room["events"].append({"seq": room["seq"], "type": kind, "sender": sender, "payload": payload or {}})
    if len(room["events"]) > _MAX_EVENTS:
        room["events"] = room["events"][-_MAX_EVENTS:]


class SignalIn(BaseModel):
    type: str = Field(pattern="^(offer|answer|ice)$")
    payload: dict


class JoinIn(BaseModel):
    room_id: str = Field(min_length=20, max_length=80, pattern="^[A-Za-z0-9_-]+$")


@router.post("/p2p/rooms", dependencies=[Depends(rate_limit)])
def create_p2p_room(ctx: Ctx = Depends(writer)):
    """Create a private, one-to-one browser audio room."""
    room_id = secrets.token_urlsafe(24)
    with _rooms_lock:
        now = time.time()
        # Opportunistically clean expired rooms without a background worker.
        for key in [k for k, v in _rooms.items() if v["expires_at"] < now or v["ended"]]:
            _rooms.pop(key, None)
        _rooms[room_id] = {
            "workspace_id": str(ctx.workspace.id), "owner": str(ctx.user.id),
            "peer": None, "events": [], "seq": 0,
            "expires_at": now + ROOM_TTL_SECONDS, "ended": False,
        }
    ctx.audit("call.p2p_created", "call", room_id)
    ctx.db.commit()
    return {"room_id": room_id, "role": "caller", "expires_in": ROOM_TTL_SECONDS}


@router.post("/p2p/join", dependencies=[Depends(rate_limit)])
def join_p2p_room(body: JoinIn, ctx: Ctx = Depends(writer)):
    with _rooms_lock:
        room = _room_or_404(body.room_id)
        uid = str(ctx.user.id)
        if uid == room["owner"]:
            raise HTTPException(409, "You created this call. Open the invite link in another account to join.")
        if room["peer"] and room["peer"] != uid:
            raise HTTPException(409, "This call already has two participants")
        room["peer"] = uid
        _event(room, "peer_joined", uid)
    ctx.audit("call.p2p_joined", "call", body.room_id)
    ctx.db.commit()
    return {"room_id": body.room_id, "role": "callee"}


@router.post("/p2p/{room_id}/signal", dependencies=[Depends(rate_limit)])
def send_signal(room_id: str, body: SignalIn, ctx: Ctx = Depends(writer)):
    # Keep signaling messages small; audio/video media never passes through this API.
    if len(json.dumps(body.payload, separators=(",", ":"))) > 64_000:
        raise HTTPException(413, "Signaling message too large")
    with _rooms_lock:
        room = _room_or_404(room_id)
        uid = str(ctx.user.id)
        if uid not in {room["owner"], room["peer"]}:
            raise HTTPException(404, "Call room not found")
        if not room["peer"]:
            raise HTTPException(409, "Waiting for the other participant")
        _event(room, body.type, uid, body.payload)
    return {"ok": True}


@router.get("/p2p/{room_id}/events")
def get_events(room_id: str, after: int = 0, ctx: Ctx = Depends(reader)):
    with _rooms_lock:
        room = _room_or_404(room_id, allow_ended=True)
        uid = str(ctx.user.id)
        if uid not in {room["owner"], room["peer"]}:
            raise HTTPException(404, "Call room not found")
        events = [e for e in room["events"] if e["seq"] > after and e["sender"] != uid]
        return {"events": events, "cursor": room["seq"], "peer_connected": bool(room["peer"]) and not room["ended"], "expires_in": max(0, int(room["expires_at"] - time.time()))}


@router.post("/p2p/{room_id}/leave")
def leave_p2p_room(room_id: str, ctx: Ctx = Depends(writer)):
    with _rooms_lock:
        room = _rooms.get(room_id)
        if not room or str(ctx.user.id) not in {room["owner"], room["peer"]}:
            return {"ok": True}
        _event(room, "ended", str(ctx.user.id))
        room["ended"] = True
    ctx.audit("call.p2p_ended", "call", room_id)
    ctx.db.commit()
    return {"ok": True}


@router.post("/room", dependencies=[Depends(rate_limit)])
async def create_room(ctx: Ctx = Depends(writer)):
    """Return a difficult-to-guess Jitsi room URL for an optional group meeting."""
    room_name = "Violet-" + secrets.token_urlsafe(18).replace("-", "").replace("_", "")
    url = f"{_jitsi_base_url()}/{room_name}"
    ctx.audit("call.room_created", "call", room_name)
    ctx.db.commit()
    return {"url": url, "provider": "jitsi"}
