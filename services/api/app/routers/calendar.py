import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..deps import Ctx, reader, writer
from ..models import CalendarEvent

router = APIRouter(prefix="/calendar", tags=["calendar"])


class EventIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    starts_at: datetime
    ends_at: datetime | None = None


def _e(e: CalendarEvent) -> dict:
    return {"id": str(e.id), "title": e.title, "notes": e.notes, "starts_at": e.starts_at.isoformat(),
            "ends_at": e.ends_at.isoformat() if e.ends_at else None}


@router.get("")
def list_(ctx: Ctx = Depends(reader), start: datetime | None = None, end: datetime | None = None):
    q = select(CalendarEvent).where(CalendarEvent.workspace_id == ctx.workspace.id)
    if start:
        q = q.where(CalendarEvent.starts_at >= start)
    if end:
        q = q.where(CalendarEvent.starts_at < end)
    return [_e(e) for e in ctx.db.scalars(q.order_by(CalendarEvent.starts_at).limit(500))]


@router.post("", status_code=201)
def create(body: EventIn, ctx: Ctx = Depends(writer)):
    if body.ends_at and body.ends_at < body.starts_at:
        raise HTTPException(422, "End time must be after the start time")
    e = CalendarEvent(workspace_id=ctx.workspace.id, created_by=ctx.user.id, title=body.title.strip(),
                      notes=body.notes, starts_at=body.starts_at, ends_at=body.ends_at)
    ctx.db.add(e); ctx.db.flush(); ctx.audit("calendar.created", "calendar_event", e.id); ctx.db.commit()
    return _e(e)


@router.delete("/{eid}", status_code=204)
def delete(eid: uuid.UUID, ctx: Ctx = Depends(writer)):
    e = ctx.db.get(CalendarEvent, eid)
    if not e or e.workspace_id != ctx.workspace.id:
        raise HTTPException(404, "Event not found")
    ctx.db.delete(e); ctx.audit("calendar.deleted", "calendar_event", eid); ctx.db.commit()
