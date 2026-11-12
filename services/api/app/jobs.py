"""Background jobs (run by services/worker). Retention purge is real and tested."""
from datetime import datetime, timedelta, timezone
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from .models import Message, Workspace


def purge_expired_messages(db: Session) -> int:
    total = 0
    for ws in db.scalars(select(Workspace).where(Workspace.retention_days.is_not(None))):
        cutoff = datetime.now(timezone.utc) - timedelta(days=ws.retention_days)
        total += db.execute(delete(Message).where(Message.workspace_id == ws.id, Message.created_at < cutoff)).rowcount
    db.commit()
    return total
