from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from ..config import get_settings
from ..deps import Ctx, manager, reader
from ..models import ApprovalRequest, AuditEvent, Conversation, Message, Task, UsageRecord
from ..providers.llm import provider_status

router = APIRouter(tags=["trust"])


@router.get("/audit")
def audit(ctx: Ctx = Depends(manager), limit: int = 100):
    rows = ctx.db.scalars(select(AuditEvent).where(AuditEvent.workspace_id == ctx.workspace.id)
                          .order_by(AuditEvent.created_at.desc()).limit(min(limit, 500))).all()
    return [{"id": str(a.id), "action": a.action, "target_type": a.target_type, "target_id": a.target_id,
             "user_id": str(a.user_id) if a.user_id else None, "created_at": a.created_at.isoformat()} for a in rows]


def _count(ctx: Ctx, col, *where) -> int:
    return ctx.db.scalar(select(func.count()).select_from(col).where(col.workspace_id == ctx.workspace.id, *where)) or 0


@router.get("/overview")
def overview(ctx: Ctx = Depends(reader)):
    s = get_settings()
    return {
        "workspace": {"id": str(ctx.workspace.id), "name": ctx.workspace.name, "kind": ctx.workspace.kind, "role": ctx.role},
        "counts": {"conversations": _count(ctx, Conversation), "messages": _count(ctx, Message),
                   "open_tasks": _count(ctx, Task, Task.status == "open"),
                   "pending_approvals": _count(ctx, ApprovalRequest, ApprovalRequest.status == "pending"),
                   "handoffs": _count(ctx, Conversation, Conversation.status == "handoff_requested")},
        "usage": {"llm_tokens": ctx.db.scalar(select(func.coalesce(func.sum(UsageRecord.input_units + UsageRecord.output_units), 0))
                                              .where(UsageRecord.workspace_id == ctx.workspace.id, UsageRecord.kind == "llm")),
                  "tts_characters": ctx.db.scalar(select(func.coalesce(func.sum(UsageRecord.input_units), 0))
                                                  .where(UsageRecord.workspace_id == ctx.workspace.id, UsageRecord.kind == "tts"))},
        "ai_mode": "live" if s.openai_api_key else "demo",
        "providers": provider_status(s),  # statuses only; never keys
    }
