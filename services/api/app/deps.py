import uuid
from dataclasses import dataclass
from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session
from .config import get_settings
from .db import get_db
from .models import AuditEvent, Membership, User, Workspace
from .security import decode_token

COOKIE = "violet_session"
SAFE = {"GET", "HEAD", "OPTIONS"}
ROLE_LEVEL = {"viewer": 1, "staff": 2, "admin": 3, "owner": 4}
PERM_LEVEL = {"read": 1, "write": 2, "manage": 3}  # manage = knowledge, approval decisions, audit, settings


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token, via_cookie = None, False
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        token = auth[7:].strip()
    elif request.cookies.get(COOKIE):
        token, via_cookie = request.cookies[COOKIE], True
    if not token:
        raise HTTPException(401, "Not authenticated")
    if via_cookie and request.method not in SAFE:
        origin = request.headers.get("origin")
        if origin and origin not in get_settings().origins:
            raise HTTPException(403, "Cross-origin request rejected")
    try:
        subject, token_version = decode_token(token)
        uid = uuid.UUID(subject)
    except ValueError:
        raise HTTPException(401, "Invalid or expired session")
    user = db.get(User, uid)
    if not user or user.token_version != token_version:
        raise HTTPException(401, "Invalid or expired session")
    return user


@dataclass
class Ctx:
    user: User
    workspace: Workspace
    role: str
    db: Session

    def require(self, perm: str) -> None:
        needed = {"read": 1, "write": 2, "manage": 3}[perm]
        if ROLE_LEVEL[self.role] < needed:
            raise HTTPException(403, "Insufficient permissions in this workspace")

    def audit(self, action: str, target_type: str | None = None, target_id=None, **meta) -> None:
        self.db.add(AuditEvent(workspace_id=self.workspace.id, user_id=self.user.id, action=action,
                               target_type=target_type, target_id=str(target_id) if target_id else None, meta=meta))


def workspace_ctx(x_workspace_id: str | None = Header(default=None), user: User = Depends(current_user),
                  db: Session = Depends(get_db)) -> Ctx:
    """Workspace comes from a header but is ALWAYS verified against membership server-side.
    Non-members get 404 so workspace existence is not disclosed."""
    if not x_workspace_id:
        raise HTTPException(400, "X-Workspace-Id header required")
    try:
        wid = uuid.UUID(x_workspace_id)
    except ValueError:
        raise HTTPException(400, "Invalid workspace id")
    m = db.scalar(select(Membership).where(Membership.user_id == user.id, Membership.workspace_id == wid))
    if not m:
        raise HTTPException(404, "Workspace not found")
    return Ctx(user=user, workspace=db.get(Workspace, wid), role=m.role, db=db)


def reader(ctx: Ctx = Depends(workspace_ctx)) -> Ctx:
    ctx.require("read"); return ctx


def writer(ctx: Ctx = Depends(workspace_ctx)) -> Ctx:
    ctx.require("write"); return ctx


def manager(ctx: Ctx = Depends(workspace_ctx)) -> Ctx:
    ctx.require("manage"); return ctx
