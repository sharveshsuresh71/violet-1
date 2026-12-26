import uuid
from datetime import date, datetime, time, timedelta
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..deps import Ctx, reader, writer
from ..models import CalendarEvent
from ..receptionist.scheduling import available_slots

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
    if not body.title.strip():
        raise HTTPException(422, "Title cannot be blank")
    if body.ends_at and body.ends_at <= body.starts_at:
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


@router.get("/availability")
def availability(
    day: date,
    open_time: time = time(9, 0),
    close_time: time = time(18, 0),
    duration_minutes: int = 30,
    slot_minutes: int = 15,
    ctx: Ctx = Depends(reader),
):
    """Suggest free workspace calendar windows; this endpoint does not book."""
    if open_time >= close_time:
        raise HTTPException(422, "open_time must be earlier than close_time")
    if not 5 <= duration_minutes <= 480:
        raise HTTPException(422, "duration_minutes must be between 5 and 480")
    if not 5 <= slot_minutes <= 240:
        raise HTTPException(422, "slot_minutes must be between 5 and 240")

    day_start = datetime.combine(day, time.min)
    day_end = day_start + timedelta(days=1)
    events = ctx.db.scalars(
        select(CalendarEvent).where(
            CalendarEvent.workspace_id == ctx.workspace.id,
            CalendarEvent.starts_at < day_end,
            CalendarEvent.starts_at >= day_start,
        ).order_by(CalendarEvent.starts_at).limit(500)
    )
    busy = []
    for event in events:
        start = event.starts_at.replace(tzinfo=None)
        end = (event.ends_at or (start + timedelta(minutes=30))).replace(tzinfo=None)
        if end > start:
            busy.append((start, end))

    slots = available_slots(day, open_time, close_time, duration_minutes, slot_minutes, busy)
    return {"date": day.isoformat(), "duration_minutes": duration_minutes,
            "slot_minutes": slot_minutes, "available_slots": slots}
