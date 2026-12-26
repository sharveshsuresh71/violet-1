import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..command_parser import parse
from ..deps import Ctx, reader, writer
from ..jobs import run_automation
from ..models import Automation

router = APIRouter(prefix="/automations", tags=["automations"])


class AutoIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    command: str = Field(min_length=1, max_length=500)
    tz: str = Field(default="UTC", max_length=64)
    hour: int = Field(ge=0, le=23)
    minute: int = Field(ge=0, le=59)


class AutoPatch(BaseModel):
    enabled: bool | None = None


def _check(body_tz: str, command: str) -> None:
    try:
        ZoneInfo(body_tz)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(422, "Unknown timezone")
    if parse(command) is None:
        raise HTTPException(422, "Write a command Violet understands, such as “show tasks” or “/task Call Priya”")


def _a(a: Automation) -> dict:
    return {"id": str(a.id), "name": a.name, "command": a.command, "tz": a.tz, "hour": a.hour, "minute": a.minute,
            "enabled": a.enabled, "last_run_at": a.last_run_at.isoformat() if a.last_run_at else None,
            "last_result": a.last_result}


def _get(ctx: Ctx, aid: uuid.UUID) -> Automation:
    a = ctx.db.get(Automation, aid)
    if not a or a.workspace_id != ctx.workspace.id:
        raise HTTPException(404, "Automation not found")
    return a


@router.get("")
def list_(ctx: Ctx = Depends(reader)):
    return [_a(a) for a in ctx.db.scalars(select(Automation).where(Automation.workspace_id == ctx.workspace.id).order_by(Automation.created_at))]


@router.post("", status_code=201)
def create(body: AutoIn, ctx: Ctx = Depends(writer)):
    _check(body.tz, body.command)
    a = Automation(workspace_id=ctx.workspace.id, created_by=ctx.user.id, name=body.name.strip(), command=body.command.strip(),
                   tz=body.tz, hour=body.hour, minute=body.minute, enabled=True)
    ctx.db.add(a); ctx.db.flush(); ctx.audit("automation.created", "automation", a.id); ctx.db.commit()
    return _a(a)


@router.patch("/{aid}")
def update(aid: uuid.UUID, body: AutoPatch, ctx: Ctx = Depends(writer)):
    a = _get(ctx, aid)
    if body.enabled is not None:
        a.enabled = body.enabled
    ctx.audit("automation.updated", "automation", a.id); ctx.db.commit()
    return _a(a)


@router.post("/{aid}/run")
def run_now(aid: uuid.UUID, ctx: Ctx = Depends(writer)):
    a = _get(ctx, aid)
    return {"result": run_automation(ctx, a)}


@router.delete("/{aid}", status_code=204)
def delete(aid: uuid.UUID, ctx: Ctx = Depends(writer)):
    a = _get(ctx, aid)
    ctx.db.delete(a); ctx.audit("automation.deleted", "automation", aid); ctx.db.commit()
