from typing import Literal
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from ..config import get_settings
from ..deps import Ctx, reader, writer
from ..models import UsageRecord, VoiceProfile
from ..providers.stt import ALLOWED, STTError, get_stt
from ..providers.tts import TTSError, get_tts
from ..security import rate_limit
from sqlalchemy import select

router = APIRouter(prefix="/voice", tags=["voice"])


class ProfileIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    reference_id: str | None = Field(default=None, max_length=128)
    model: str | None = Field(default=None, max_length=64)
    speed: float | None = Field(default=None, ge=0.5, le=2.0)
    language: Literal["en", "ta", "hi", "ta-en"] | None = None
    audio_format: Literal["mp3", "wav", "opus"] | None = None
    greeting: str | None = Field(default=None, max_length=500)


class SynthIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


def _profile(ctx: Ctx) -> VoiceProfile:
    p = ctx.db.scalar(select(VoiceProfile).where(VoiceProfile.workspace_id == ctx.workspace.id))
    if not p:
        p = VoiceProfile(workspace_id=ctx.workspace.id); ctx.db.add(p); ctx.db.flush()
    return p


def _p(p: VoiceProfile, tts) -> dict:
    return {"name": p.name, "reference_id": p.reference_id, "model": p.model, "speed": p.speed, "language": p.language,
            "audio_format": p.audio_format, "greeting": p.greeting, "tts_configured": tts.configured,
            "stt_configured": get_stt() is not None, "streaming": False}


@router.get("/profile")
def get_profile(ctx: Ctx = Depends(reader), tts=Depends(get_tts)):
    p = _profile(ctx); ctx.db.commit()
    return _p(p, tts)


@router.put("/profile")
def put_profile(body: ProfileIn, ctx: Ctx = Depends(writer), tts=Depends(get_tts)):
    ctx.require("manage") if ctx.workspace.kind == "business" else None
    p = _profile(ctx)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(p, k, v)
    ctx.audit("voice.profile_updated"); ctx.db.commit()
    return _p(p, tts)


@router.post("/synthesize", dependencies=[Depends(rate_limit)])
async def synthesize(body: SynthIn, ctx: Ctx = Depends(writer), tts=Depends(get_tts)):
    p = _profile(ctx)
    try:
        audio, ctype = await tts.synthesize(body.text, reference_id=p.reference_id, fmt=p.audio_format,
                                            speed=p.speed, model=p.model)
    except TTSError as e:
        raise HTTPException(e.status, str(e))
    ctx.db.add(UsageRecord(workspace_id=ctx.workspace.id, kind="tts", provider="fish_audio", model=p.model or get_settings().fish_model,
                           input_units=len(body.text)))
    ctx.db.commit()
    return Response(audio, media_type=ctype, headers={"Cache-Control": "no-store"})


@router.post("/transcribe", dependencies=[Depends(rate_limit)])
async def transcribe(file: UploadFile = File(...), language: str | None = Form(default=None),
                     ctx: Ctx = Depends(writer), stt=Depends(get_stt)):
    s = get_settings()
    ctype = (file.content_type or "").split(";")[0].strip().lower()
    if ctype not in ALLOWED:
        raise HTTPException(415, f"Unsupported audio type; allowed: {sorted(ALLOWED)}")
    audio = await file.read(s.max_audio_bytes + 1)
    if len(audio) > s.max_audio_bytes:
        raise HTTPException(413, "Audio file too large")
    if not audio:
        raise HTTPException(422, "Empty audio file")
    if language and language not in {"en", "ta", "hi"}:
        raise HTTPException(422, "language must be one of en, ta, hi (code-switched speech: omit and let the provider detect)")
    if stt is None:
        raise HTTPException(503, "Speech recognition is not configured (set STT_PROVIDER=openai and OPENAI_API_KEY)")
    try:
        text = await stt.transcribe(audio, file.filename or "audio", ctype, language)
    except STTError as e:
        raise HTTPException(e.status, str(e))
    ctx.db.add(UsageRecord(workspace_id=ctx.workspace.id, kind="stt", provider=stt.name, model=s.stt_model, input_units=len(audio)))
    ctx.db.commit()
    return {"text": text}
