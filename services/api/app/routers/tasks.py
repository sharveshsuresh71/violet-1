import uuid
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..deps import Ctx, reader, writer
from ..models import Task

router = APIRouter(prefix="/tasks", tags=["tasks"])


class TaskIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    notes: str | None = Field(default=None, max_length=4000)
    due_at: datetime | None = None


class TaskPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    notes: str | None = Field(default=None, max_length=4000)
    due_at: datetime | None = None
    status: Literal["open", "done"] | None = None


def _t(t: Task) -> dict:
    return {"id": str(t.id), "title": t.title, "notes": t.notes, "status": t.status,
            "due_at": t.due_at.isoformat() if t.due_at else None, "created_at": t.created_at.isoformat()}


def _get(ctx: Ctx, tid: uuid.UUID) -> Task:
    t = ctx.db.get(Task, tid)
    if not t or t.workspace_id != ctx.workspace.id:
        raise HTTPException(404, "Task not found")
    return t


@router.get("")
def list_(ctx: Ctx = Depends(reader), status: Literal["open", "done"] | None = None, due_before: datetime | None = None):
    q = select(Task).where(Task.workspace_id == ctx.workspace.id)
    if status:
        q = q.where(Task.status == status)
    if due_before:
        q = q.where(Task.due_at.is_not(None), Task.due_at <= due_before)
    return [_t(t) for t in ctx.db.scalars(q.order_by(Task.created_at.desc()).limit(500))]


@router.post("", status_code=201)
def create(body: TaskIn, ctx: Ctx = Depends(writer)):
    t = Task(workspace_id=ctx.workspace.id, created_by=ctx.user.id, title=body.title.strip(), notes=body.notes, due_at=body.due_at)
    ctx.db.add(t); ctx.db.flush(); ctx.audit("task.created", "task", t.id); ctx.db.commit()
    return _t(t)


@router.patch("/{tid}")
def update(tid: uuid.UUID, body: TaskPatch, ctx: Ctx = Depends(writer)):
    t = _get(ctx, tid)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(t, k, v)
    if body.status:
        t.completed_at = datetime.now(timezone.utc) if body.status == "done" else None
    ctx.audit("task.updated", "task", t.id); ctx.db.commit()
    return _t(t)


@router.delete("/{tid}", status_code=204)
def delete(tid: uuid.UUID, ctx: Ctx = Depends(writer)):
    t = _get(ctx, tid)
    ctx.db.delete(t); ctx.audit("task.deleted", "task", tid); ctx.db.commit()
