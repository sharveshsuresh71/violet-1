"""Free Jitsi Meet room creation; no Daily.co account or API key required."""
import secrets
import os
from urllib.parse import urlparse
from fastapi import APIRouter, Depends, HTTPException
from ..deps import Ctx, writer
from ..security import rate_limit

router = APIRouter(prefix="/calls", tags=["calls"])
DEFAULT_JITSI_BASE_URL = "https://meet.jit.si"

def _jitsi_base_url() -> str:
    raw = os.getenv("JITSI_BASE_URL", DEFAULT_JITSI_BASE_URL).strip().rstrip("/")
    parsed = urlparse(raw)
    if parsed.scheme != "https" or not parsed.netloc or parsed.path not in ("", "/"):
        raise HTTPException(503, "JITSI_BASE_URL must be an HTTPS origin")
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise HTTPException(503, "JITSI_BASE_URL must be a plain HTTPS origin")
    return raw

@router.post("/room", dependencies=[Depends(rate_limit)])
async def create_room(ctx: Ctx = Depends(writer)):
    """Return a difficult-to-guess Jitsi room URL without a provider API key."""
    room_name = "Violet-" + secrets.token_urlsafe(18).replace("-", "").replace("_", "")
    url = f"{_jitsi_base_url()}/{room_name}"
    ctx.audit("call.room_created", "call", room_name)
    ctx.db.commit()
    return {"url": url, "provider": "jitsi"}
