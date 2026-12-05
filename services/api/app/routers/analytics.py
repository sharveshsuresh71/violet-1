from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from ..deps import Ctx, reader
from ..models import Contact, Task, UsageRecord

router = APIRouter(tags=["analytics"])


@router.get("/analytics")
def analytics(ctx: Ctx = Depends(reader)):
    ws, db = ctx.workspace.id, ctx.db
    since = datetime.now(timezone.utc) - timedelta(days=30)
    open_tasks = db.scalar(select(func.count()).select_from(Task).where(Task.workspace_id == ws, Task.status == "open")) or 0
    done_tasks = db.scalar(select(func.count()).select_from(Task).where(Task.workspace_id == ws, Task.status == "done")) or 0
    total_contacts = db.scalar(select(func.count()).select_from(Contact).where(Contact.workspace_id == ws)) or 0
    by_status = {(s or "none"): n for s, n in db.execute(
        select(Contact.lead_status, func.count()).where(Contact.workspace_id == ws).group_by(Contact.lead_status)).all()}
    usage = [{"kind": k, "units": int(u or 0), "calls": int(c or 0)} for k, u, c in db.execute(
        select(UsageRecord.kind, func.sum(UsageRecord.input_units + UsageRecord.output_units), func.count())
        .where(UsageRecord.workspace_id == ws, UsageRecord.created_at >= since)
        .group_by(UsageRecord.kind)).all()]
    return {
        "tasks": {"open": open_tasks, "done": done_tasks},
        "contacts": {"total": total_contacts, "by_status": by_status},
        "usage_30d": usage,
    }
