import secrets
import time
import httpx
from fastapi import APIRouter, Depends, HTTPException
from ..config import get_settings
from ..deps import Ctx, writer
from ..security import rate_limit

router = APIRouter(prefix="/calls", tags=["calls"])
DAILY_ROOMS = "https://api.daily.co/v1/rooms"
ROOM_LIFETIME_SECONDS = 2 * 60 * 60   # rooms expire after 2 hours


@router.post("/room", dependencies=[Depends(rate_limit)])
async def create_room(ctx: Ctx = Depends(writer)):
    """Creates a Daily call room with an unguessable name that ends itself after two hours."""
    key = get_settings().daily_api_key
    if not key:
        raise HTTPException(503, "Calls are not set up yet: DAILY_API_KEY is missing on the API host")
    body = {
        "name": "violet-" + secrets.token_hex(8),
        "properties": {"exp": int(time.time()) + ROOM_LIFETIME_SECONDS, "eject_at_room_exp": True, "enable_chat": True},
    }
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post(DAILY_ROOMS, json=body, headers={"Authorization": f"Bearer {key}"})
    except httpx.HTTPError:
        raise HTTPException(502, "Daily is unreachable right now")
    if r.status_code >= 400:
        raise HTTPException(502, f"Daily returned HTTP {r.status_code}")
    url = r.json().get("url")
    if not url:
        raise HTTPException(502, "Daily returned no room link")
    ctx.audit("call.room_created", "call", body["name"]); ctx.db.commit()
    return {"url": url}
