import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from ..deps import Ctx, reader, writer
from ..models import Conversation, MemoryEntry, Message, Task, UsageRecord
from ..orchestrator import build_system, history
from ..providers.llm import ProviderError, get_llm
from ..security import rate_limit

router = APIRouter(prefix="/conversations", tags=["conversations"])


class ConvIn(BaseModel):
    title: str | None = Field(default=None, max_length=200)

    @field_validator("title")
    @classmethod
    def _title(cls, value: str | None) -> str | None:
        if value is None:
            return value
        value = value.strip()
        return value or None


class MsgIn(BaseModel):
    content: str = Field(min_length=1, max_length=8000)

    @field_validator("content")
    @classmethod
    def _content(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("message cannot be blank")
        return value


def _m(m: Message) -> dict:
    return {"id": str(m.id), "role": m.role, "content": m.content, "provider": m.provider, "model": m.model,
            "is_demo": m.is_demo, "created_at": m.created_at.isoformat()}


def _conv(ctx: Ctx, cid: uuid.UUID) -> Conversation:
    c = ctx.db.get(Conversation, cid)
    if not c or c.workspace_id != ctx.workspace.id:
        raise HTTPException(404, "Conversation not found")
    if ctx.workspace.kind == "personal" and c.created_by != ctx.user.id:
        raise HTTPException(404, "Conversation not found")
    return c


@router.post("", status_code=201)
def create(body: ConvIn, ctx: Ctx = Depends(writer)):
    c = Conversation(workspace_id=ctx.workspace.id, created_by=ctx.user.id, title=(body.title or "New conversation").strip())
    ctx.db.add(c); ctx.audit("conversation.created", "conversation", c.id); ctx.db.commit()
    return {"id": str(c.id), "title": c.title, "status": c.status, "updated_at": c.updated_at.isoformat()}


@router.get("")
def list_(ctx: Ctx = Depends(reader), limit: int = 50):
    q = select(Conversation).where(Conversation.workspace_id == ctx.workspace.id)
    if ctx.workspace.kind == "personal":
        q = q.where(Conversation.created_by == ctx.user.id)
    rows = ctx.db.scalars(q.order_by(Conversation.updated_at.desc()).limit(min(limit, 200))).all()
    return [{"id": str(c.id), "title": c.title, "status": c.status, "updated_at": c.updated_at.isoformat()} for c in rows]


@router.get("/{cid}/messages")
def messages(cid: uuid.UUID, ctx: Ctx = Depends(reader)):
    c = _conv(ctx, cid)
    rows = ctx.db.scalars(select(Message).where(Message.conversation_id == c.id).order_by(Message.created_at)).all()
    return [_m(m) for m in rows]


def _command(ctx: Ctx, text: str) -> str | None:
    """Commands (slash or natural) perform REAL, local actions only. Same engine as the dashboard command bar."""
    from .commands import execute
    from ..command_parser import parse
    p = parse(text)
    if p is None or p.name in ("go", "mode"):  # navigation is a client-side action; keep it out of the transcript
        return None
    out = execute(ctx, p)
    return out.reply if out.handled else None


@router.post("/{cid}/messages", status_code=201, dependencies=[Depends(rate_limit)])
async def send(cid: uuid.UUID, body: MsgIn, ctx: Ctx = Depends(writer), llm=Depends(get_llm)):
    c = _conv(ctx, cid)
    user_msg = Message(conversation_id=c.id, workspace_id=ctx.workspace.id, role="user", content=body.content.strip())
    ctx.db.add(user_msg)
    c.updated_at = datetime.now(timezone.utc)
    if c.title == "New conversation":
        c.title = body.content.strip()[:60]
    if c.status == "handoff_requested":
        ctx.db.commit()  # human operator owns this conversation: AI does not reply
        return {"user_message": _m(user_msg), "assistant_message": None, "note": "Awaiting human operator"}
    cmd = _command(ctx, user_msg.content)
    if cmd is not None:
        reply = Message(conversation_id=c.id, workspace_id=ctx.workspace.id, role="assistant", content=cmd, provider="local", model="command")
    else:
        ctx.db.flush()
        try:
            res = await llm.generate(build_system(ctx.db, ctx.workspace), history(ctx.db, c.id))
        except ProviderError as e:
            ctx.db.commit()  # keep the user's message; no fake assistant reply
            raise HTTPException(e.status, str(e))
        reply = Message(conversation_id=c.id, workspace_id=ctx.workspace.id, role="assistant", content=res.text,
                        provider=res.provider, model=res.model, is_demo=res.is_demo)
        ctx.db.add(UsageRecord(workspace_id=ctx.workspace.id, kind="llm", provider=res.provider, model=res.model,
                               input_units=res.input_tokens, output_units=res.output_tokens))
    ctx.db.add(reply); ctx.db.commit()
    return {"user_message": _m(user_msg), "assistant_message": _m(reply)}


@router.post("/{cid}/handoff")
def handoff(cid: uuid.UUID, ctx: Ctx = Depends(writer)):
    if ctx.workspace.kind != "business":
        raise HTTPException(400, "Human handoff is a business-workspace feature")
    c = _conv(ctx, cid)
    c.status = "handoff_requested"
    ctx.audit("conversation.handoff_requested", "conversation", c.id); ctx.db.commit()
    return {"id": str(c.id), "status": c.status}
