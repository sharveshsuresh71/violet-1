from typing import Literal
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..db import get_db
from ..deps import Ctx, current_user, manager, reader
from ..models import AuditEvent, Membership, User, VoiceProfile, Workspace
from ..security import rate_limit

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


class WorkspaceIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: Literal["personal", "business"] = "business"

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("workspace name cannot be blank")
        return value


class SettingsIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    retention_days: int | None = Field(default=None, ge=1, le=3650)
    recording_consent_required: bool | None = None


def _w(w: Workspace, role: str) -> dict:
    return {"id": str(w.id), "name": w.name, "kind": w.kind, "role": role, "retention_days": w.retention_days,
            "recording_consent_required": w.recording_consent_required}


@router.get("")
def list_workspaces(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ms = db.scalars(select(Membership).where(Membership.user_id == user.id)).all()
    return [_w(m.workspace, m.role) for m in ms]


@router.post("", status_code=201, dependencies=[Depends(rate_limit)])
def create_workspace(body: WorkspaceIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    ws = Workspace(name=body.name.strip(), kind=body.kind, owner_id=user.id)
    db.add(ws); db.flush()
    db.add_all([Membership(user_id=user.id, workspace_id=ws.id, role="owner"), VoiceProfile(workspace_id=ws.id),
                AuditEvent(workspace_id=ws.id, user_id=user.id, action="workspace.created", meta={"kind": body.kind})])
    db.commit()
    return _w(ws, "owner")


@router.get("/current")
def current(ctx: Ctx = Depends(reader)):
    return _w(ctx.workspace, ctx.role)


@router.patch("/current/settings")
def update_settings(body: SettingsIn, ctx: Ctx = Depends(manager)):
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(ctx.workspace, k, v)
    ctx.audit("workspace.settings_updated", "workspace", ctx.workspace.id, fields=list(body.model_dump(exclude_unset=True)))
    ctx.db.commit()
    return _w(ctx.workspace, ctx.role)
