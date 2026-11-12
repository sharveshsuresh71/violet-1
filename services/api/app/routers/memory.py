import uuid
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..deps import Ctx, reader, writer
from ..models import MemoryEntry

router = APIRouter(prefix="/memory", tags=["memory"])
Category = Literal["preference", "fact", "instruction", "context", "task_history"]


class MemIn(BaseModel):
    category: Category = "fact"
    content: str = Field(min_length=1, max_length=2000)


class MemPatch(BaseModel):
    category: Category | None = None
    content: str | None = Field(default=None, min_length=1, max_length=2000)


def _m(m: MemoryEntry) -> dict:
    return {"id": str(m.id), "category": m.category, "content": m.content, "source": m.source,
            "created_at": m.created_at.isoformat(), "updated_at": m.updated_at.isoformat()}


def personal(ctx: Ctx) -> Ctx:
    if ctx.workspace.kind != "personal":
        raise HTTPException(400, "Memory exists only in personal workspaces (workspace isolation)")
    return ctx


def _get(ctx: Ctx, mid: uuid.UUID) -> MemoryEntry:
    m = ctx.db.get(MemoryEntry, mid)
    if not m or m.workspace_id != ctx.workspace.id:
        raise HTTPException(404, "Memory not found")
    return m


@router.get("")
def list_(ctx: Ctx = Depends(reader), q: str | None = None, category: Category | None = None):
    personal(ctx)
    stmt = select(MemoryEntry).where(MemoryEntry.workspace_id == ctx.workspace.id)
    if q:
        stmt = stmt.where(MemoryEntry.content.ilike(f"%{q.replace('%', '').replace('_', '')}%"))
    if category:
        stmt = stmt.where(MemoryEntry.category == category)
    return [_m(m) for m in ctx.db.scalars(stmt.order_by(MemoryEntry.updated_at.desc()).limit(500))]


@router.get("/export")
def export(ctx: Ctx = Depends(reader)):
    personal(ctx)
    rows = ctx.db.scalars(select(MemoryEntry).where(MemoryEntry.workspace_id == ctx.workspace.id)).all()
    ctx.audit("memory.exported"); ctx.db.commit()
    return {"exported_at": datetime.now(timezone.utc).isoformat(), "entries": [_m(m) for m in rows]}


@router.post("", status_code=201)
def create(body: MemIn, ctx: Ctx = Depends(writer)):
    personal(ctx)
    m = MemoryEntry(workspace_id=ctx.workspace.id, category=body.category, content=body.content.strip())
    ctx.db.add(m); ctx.db.flush(); ctx.audit("memory.created", "memory", m.id); ctx.db.commit()
    return _m(m)


@router.patch("/{mid}")
def update(mid: uuid.UUID, body: MemPatch, ctx: Ctx = Depends(writer)):
    personal(ctx)
    m = _get(ctx, mid)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(m, k, v)
    m.updated_at = datetime.now(timezone.utc)
    ctx.audit("memory.updated", "memory", m.id); ctx.db.commit()
    return _m(m)


@router.delete("/{mid}", status_code=204)
def delete(mid: uuid.UUID, ctx: Ctx = Depends(writer)):
    personal(ctx)
    m = _get(ctx, mid)
    ctx.db.delete(m); ctx.audit("memory.deleted", "memory", mid); ctx.db.commit()
