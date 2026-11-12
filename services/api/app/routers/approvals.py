import uuid
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..deps import Ctx, manager, reader, writer
from ..models import ApprovalRequest

router = APIRouter(prefix="/approvals", tags=["approvals"])


class ApprovalIn(BaseModel):
    action_type: str = Field(min_length=1, max_length=48, pattern=r"^[a-z0-9_.]+$")
    summary: str = Field(min_length=1, max_length=500)
    payload: dict = Field(default_factory=dict)


def _a(a: ApprovalRequest) -> dict:
    return {"id": str(a.id), "action_type": a.action_type, "summary": a.summary, "payload": a.payload, "status": a.status,
            "created_at": a.created_at.isoformat(), "decided_at": a.decided_at.isoformat() if a.decided_at else None}


def _get(ctx: Ctx, aid: uuid.UUID) -> ApprovalRequest:
    a = ctx.db.get(ApprovalRequest, aid)
    if not a or a.workspace_id != ctx.workspace.id:
        raise HTTPException(404, "Approval not found")
    return a


@router.get("")
def list_(ctx: Ctx = Depends(reader), status: Literal["pending", "approved", "rejected"] | None = None):
    q = select(ApprovalRequest).where(ApprovalRequest.workspace_id == ctx.workspace.id)
    if status:
        q = q.where(ApprovalRequest.status == status)
    return [_a(a) for a in ctx.db.scalars(q.order_by(ApprovalRequest.created_at.desc()).limit(200))]


@router.post("", status_code=201)
def create(body: ApprovalIn, ctx: Ctx = Depends(writer)):
    a = ApprovalRequest(workspace_id=ctx.workspace.id, requested_by=ctx.user.id, **body.model_dump())
    ctx.db.add(a); ctx.db.flush(); ctx.audit("approval.requested", "approval", a.id, action_type=a.action_type); ctx.db.commit()
    return _a(a)


def _decide(ctx: Ctx, aid: uuid.UUID, status: str) -> dict:
    a = _get(ctx, aid)
    if a.status != "pending":
        raise HTTPException(409, f"Already {a.status}")
    a.status, a.decided_by, a.decided_at = status, ctx.user.id, datetime.now(timezone.utc)
    ctx.audit(f"approval.{status}", "approval", a.id); ctx.db.commit()
    return {**_a(a), "executed": False,
            "note": "Decision recorded. No executor is connected for this action type in the MVP, so nothing was performed."}


@router.post("/{aid}/approve")
def approve(aid: uuid.UUID, ctx: Ctx = Depends(manager)):
    return _decide(ctx, aid, "approved")


@router.post("/{aid}/reject")
def reject(aid: uuid.UUID, ctx: Ctx = Depends(manager)):
    return _decide(ctx, aid, "rejected")
