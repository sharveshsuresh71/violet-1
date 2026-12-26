from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..command_parser import HELP, Parsed, parse
from ..deps import Ctx, writer
from ..models import MemoryEntry, Task
from ..security import rate_limit

router = APIRouter(prefix="/commands", tags=["commands"])


class CmdIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class CmdOut(BaseModel):
    handled: bool
    reply: str = ""
    mood: str = "idle"                 # drives the husky: idle | happy | thinking | sad
    action: dict | None = None         # client-side navigation / mode change


def _open_tasks(ctx: Ctx) -> list[Task]:
    return list(ctx.db.scalars(select(Task).where(Task.workspace_id == ctx.workspace.id, Task.status == "open")
                               .order_by(Task.created_at.desc()).limit(50)))


def execute(ctx: Ctx, p: Parsed) -> CmdOut:
    """Runs one parsed command inside the caller's verified workspace."""
    from datetime import datetime, timezone
    if p.name == "help":
        return CmdOut(handled=True, reply=HELP, mood="happy")
    if p.name == "task":
        t = Task(workspace_id=ctx.workspace.id, created_by=ctx.user.id, title=p.arg)
        ctx.db.add(t); ctx.db.flush(); ctx.audit("task.created_via_command", "task", t.id); ctx.db.commit()
        return CmdOut(handled=True, reply=f"Added task: {p.arg}", mood="happy", action={"type": "refresh"})
    if p.name == "remember":
        if ctx.workspace.kind != "personal":
            return CmdOut(handled=True, reply="Memory is only available in personal workspaces.", mood="sad")
        ctx.db.add(MemoryEntry(workspace_id=ctx.workspace.id, category="fact", content=p.arg, source="command"))
        ctx.audit("memory.created_via_command"); ctx.db.commit()
        return CmdOut(handled=True, reply="Saved to your memory. You can review or delete it on the Memory page.", mood="happy")
    if p.name == "list":
        ts = _open_tasks(ctx)
        if not ts:
            return CmdOut(handled=True, reply="Nothing open. You're all caught up.", mood="happy")
        lines = "\n".join(f"{i}. {t.title}" for i, t in enumerate(ts[:10], 1))
        return CmdOut(handled=True, reply=f"You have {len(ts)} open:\n{lines}", mood="idle")
    if p.name == "done":
        ts = _open_tasks(ctx)
        target = None
        if p.arg.isdigit():
            i = int(p.arg)
            target = ts[i - 1] if 1 <= i <= len(ts) else None
        else:
            hits = [t for t in ts if p.arg.lower() in t.title.lower()]
            if len(hits) > 1:
                return CmdOut(handled=True, reply=f"“{p.arg}” matches {len(hits)} tasks. Use the number from “show tasks”.", mood="thinking")
            target = hits[0] if hits else None
        if not target:
            return CmdOut(handled=True, reply="I couldn't find that task. Say “show tasks” to see the numbers.", mood="sad")
        target.status = "done"; target.completed_at = datetime.now(timezone.utc)
        ctx.audit("task.completed_via_command", "task", target.id); ctx.db.commit()
        return CmdOut(handled=True, reply=f"Done: {target.title}", mood="happy", action={"type": "refresh"})
    if p.name == "go":
        return CmdOut(handled=True, reply=f"Opening {p.arg}.", mood="idle", action={"type": "go", "view": p.arg})
    if p.name == "mode":
        return CmdOut(handled=True, reply="Woof! Big dog mode." if p.arg == "big" else "Pup mode on.", mood="happy",
                      action={"type": "mode", "mode": p.arg})
    return CmdOut(handled=False)


@router.post("", response_model=CmdOut, dependencies=[Depends(rate_limit)])
def run(body: CmdIn, ctx: Ctx = Depends(writer)):
    p = parse(body.text)
    if p is None:
        return CmdOut(handled=False, mood="thinking")
    return execute(ctx, p)
