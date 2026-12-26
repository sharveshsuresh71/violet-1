"""Background jobs (run by services/worker). Retention purge and scheduled automations."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from .command_parser import parse
from .routers.commands import execute
from .deps import Ctx
from .models import Automation, Membership, Message, User, Workspace


def purge_expired_messages(db: Session) -> int:
    total = 0
    for ws in db.scalars(select(Workspace).where(Workspace.retention_days.is_not(None))):
        cutoff = datetime.now(timezone.utc) - timedelta(days=ws.retention_days)
        total += db.execute(delete(Message).where(Message.workspace_id == ws.id, Message.created_at < cutoff)).rowcount
    db.commit()
    return total


def is_due(a: Automation, now: datetime) -> bool:
    """True once per local day, at or after the automation's local run time in its own timezone."""
    zone = ZoneInfo(a.tz)
    local = now.astimezone(zone)
    target = local.replace(hour=a.hour, minute=a.minute, second=0, microsecond=0)
    if local < target:
        return False
    if a.last_run_at is None:
        return True
    return a.last_run_at.astimezone(zone) < target


def run_automation(ctx: Ctx, a: Automation) -> str:
    """Runs one automation through the same command path as the chat, as the caller, and records the result."""
    p = parse(a.command)
    result = "Command no longer understood" if p is None else (execute(ctx, p).reply[:300] or "Done")
    a.last_run_at = datetime.now(timezone.utc)
    a.last_result = result
    ctx.db.commit()
    return result


def run_due_automations(db: Session, now: datetime | None = None) -> int:
    """Worker entrypoint: runs every enabled automation whose local time has come today, as its owner."""
    now = now or datetime.now(timezone.utc)
    count = 0
    for a in db.scalars(select(Automation).where(Automation.enabled.is_(True))):
        try:
            if not is_due(a, now):
                continue
            owner = db.get(User, a.created_by)
            ws = db.get(Workspace, a.workspace_id)
            m = db.scalar(select(Membership).where(Membership.user_id == a.created_by, Membership.workspace_id == a.workspace_id))
            p = parse(a.command)
            if owner and ws and m and p:
                a.last_result = execute(Ctx(user=owner, workspace=ws, role=m.role, db=db), p).reply[:300] or "Done"
            else:
                a.last_result = "Skipped: owner or workspace no longer available"
            a.last_run_at = now
            db.commit()
            count += 1
        except Exception:  # one bad automation must not stop the others
            db.rollback()
    return count
