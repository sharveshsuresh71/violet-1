import re
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..config import get_settings
from ..db import get_db
from ..deps import COOKIE, current_user
from ..models import AuditEvent, Membership, User, VoiceProfile, Workspace
from ..security import create_token, hash_password, rate_limit, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class Creds(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(min_length=8, max_length=72)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        v = v.strip().lower()
        if not EMAIL.match(v):
            raise ValueError("invalid email")
        return v

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        if len(v.encode()) > 72:
            raise ValueError("password too long (72 bytes max)")
        return v


class RegisterIn(Creds):
    display_name: str = Field(min_length=1, max_length=120)

    @field_validator("display_name")
    @classmethod
    def _display_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("display name cannot be blank")
        return value


def _session(resp: Response, user: User) -> dict:
    token = create_token(str(user.id), token_version=user.token_version)
    s = get_settings()
    resp.set_cookie(COOKIE, token, httponly=True, samesite="lax", secure=s.cookie_secure,
                    max_age=s.access_token_minutes * 60, path="/")
    return {"access_token": token, "token_type": "bearer", "user": _user(user)}


def _user(u: User) -> dict:
    return {"id": str(u.id), "email": u.email, "display_name": u.display_name}


@router.post("/register", status_code=201, dependencies=[Depends(rate_limit)])
def register(body: RegisterIn, resp: Response, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "Email already registered")
    user = User(email=body.email, password_hash=hash_password(body.password), display_name=body.display_name.strip())
    db.add(user); db.flush()
    ws = Workspace(name="Personal", kind="personal", owner_id=user.id)
    db.add(ws); db.flush()
    db.add_all([Membership(user_id=user.id, workspace_id=ws.id, role="owner"), VoiceProfile(workspace_id=ws.id),
                AuditEvent(workspace_id=ws.id, user_id=user.id, action="user.registered")])
    db.commit()
    return _session(resp, user)


@router.post("/login", dependencies=[Depends(rate_limit)])
def login(body: Creds, resp: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if not verify_password(body.password, user.password_hash if user else None):
        raise HTTPException(401, "Invalid email or password")
    db.add(AuditEvent(user_id=user.id, action="user.login")); db.commit()
    return _session(resp, user)


@router.post("/logout", status_code=204)
def logout(resp: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    # Incrementing the token version revokes every previously issued bearer/cookie token.
    user.token_version += 1
    db.commit()
    resp.delete_cookie(COOKIE, path="/", httponly=True, secure=get_settings().cookie_secure, samesite="lax")


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ms = db.scalars(select(Membership).where(Membership.user_id == user.id)).all()
    return {**_user(user), "workspaces": [{"id": str(m.workspace.id), "name": m.workspace.name,
                                            "kind": m.workspace.kind, "role": m.role} for m in ms]}
