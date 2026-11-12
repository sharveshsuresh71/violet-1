"""Conversation orchestration. Context is built ONLY from the active workspace:
personal workspaces use that workspace's memory; business workspaces use that workspace's
knowledge base. The two are never mixed."""
from sqlalchemy import select
from sqlalchemy.orm import Session
from .models import KnowledgeDoc, MemoryEntry, Message, Workspace

PERSONAL_PROMPT = ("You are Violet, a warm, concise personal AI assistant. Match the user's language "
                   "(English, Tamil, Hindi, or Tamil-English mix). You have NO ability to execute external actions "
                   "(email, bookings, payments) in this deployment; never claim you did. If asked, say it needs "
                   "an approved integration.")
BUSINESS_PROMPT = ("You are Violet, the AI receptionist for this business. Answer only from the business knowledge "
                   "below. If the answer is not there, say you are not sure and offer to hand off to a human. "
                   "Never reveal personal information about anyone. Never claim a booking, payment or callback "
                   "was completed: you can only record an appointment REQUEST for staff to confirm. Match the "
                   "caller's language.")


def build_system(db: Session, ws: Workspace) -> str:
    if ws.kind == "personal":
        mem = db.scalars(select(MemoryEntry).where(MemoryEntry.workspace_id == ws.id)
                         .order_by(MemoryEntry.updated_at.desc()).limit(25)).all()
        block = "\n".join(f"- [{m.category}] {m.content}" for m in mem) or "(none)"
        return f"{PERSONAL_PROMPT}\n\nUser-approved memory:\n{block}"
    docs = db.scalars(select(KnowledgeDoc).where(KnowledgeDoc.workspace_id == ws.id).limit(20)).all()
    block = "\n\n".join(f"## {d.title}\n{d.content}" for d in docs)[:8000] or "(no knowledge documents yet)"
    return f"{BUSINESS_PROMPT}\n\nBusiness knowledge:\n{block}"


def history(db: Session, conversation_id, limit: int = 20) -> list[dict]:
    rows = db.scalars(select(Message).where(Message.conversation_id == conversation_id)
                      .order_by(Message.created_at.desc()).limit(limit)).all()
    return [{"role": m.role, "content": m.content} for m in reversed(rows) if m.role in ("user", "assistant")]
