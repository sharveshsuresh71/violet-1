import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..deps import Ctx, reader, writer
from ..models import Agent

router = APIRouter(prefix="/agents", tags=["agents"])


class AgentIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    instructions: str = Field(min_length=1, max_length=4000)


def _a(a: Agent) -> dict:
    return {"id": str(a.id), "name": a.name, "instructions": a.instructions}


@router.get("")
def list_(ctx: Ctx = Depends(reader)):
    return [_a(a) for a in ctx.db.scalars(select(Agent).where(Agent.workspace_id == ctx.workspace.id).order_by(Agent.created_at))]


@router.post("", status_code=201)
def create(body: AgentIn, ctx: Ctx = Depends(writer)):
    a = Agent(workspace_id=ctx.workspace.id, created_by=ctx.user.id, name=body.name.strip(), instructions=body.instructions.strip())
    ctx.db.add(a); ctx.db.flush(); ctx.audit("agent.created", "agent", a.id); ctx.db.commit()
    return _a(a)


@router.delete("/{aid}", status_code=204)
def delete(aid: uuid.UUID, ctx: Ctx = Depends(writer)):
    a = ctx.db.get(Agent, aid)
    if not a or a.workspace_id != ctx.workspace.id:
        raise HTTPException(404, "Agent not found")
    ctx.db.delete(a); ctx.audit("agent.deleted", "agent", aid); ctx.db.commit()
