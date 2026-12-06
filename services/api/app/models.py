import uuid
from datetime import datetime, timezone
from sqlalchemy import (JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text,
                        UniqueConstraint, Uuid)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


def pk() -> Mapped[uuid.UUID]:
    return mapped_column(Uuid, primary_key=True, default=uuid.uuid4)


def ts() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), default=now)


def ws_fk() -> Mapped[uuid.UUID]:
    return mapped_column(Uuid, ForeignKey("workspaces.id", ondelete="CASCADE"), index=True)


class User(Base):
    __tablename__ = "users"
    id = pk()
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    display_name: Mapped[str] = mapped_column(String(120))
    token_version: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at = ts()


class Workspace(Base):
    __tablename__ = "workspaces"
    id = pk()
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(16))  # personal | business
    owner_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    retention_days: Mapped[int | None] = mapped_column(Integer, nullable=True)  # None = keep
    recording_consent_required: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at = ts()


class Membership(Base):
    __tablename__ = "memberships"
    __table_args__ = (UniqueConstraint("user_id", "workspace_id"),)
    id = pk()
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    workspace_id = ws_fk()
    role: Mapped[str] = mapped_column(String(16))  # owner | admin | staff | viewer
    workspace: Mapped[Workspace] = relationship()


class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (Index("ix_conv_ws_updated", "workspace_id", "updated_at"),)
    id = pk()
    workspace_id = ws_fk()
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(String(200), default="New conversation")
    channel: Mapped[str] = mapped_column(String(16), default="web")
    status: Mapped[str] = mapped_column(String(24), default="active")  # active | handoff_requested | closed
    created_at = ts()
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Message(Base):
    __tablename__ = "messages"
    id = pk()
    conversation_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("conversations.id", ondelete="CASCADE"), index=True)
    workspace_id = ws_fk()
    role: Mapped[str] = mapped_column(String(12))  # user | assistant | system
    content: Mapped[str] = mapped_column(Text)
    provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at = ts()


class Task(Base):
    __tablename__ = "tasks"
    id = pk()
    workspace_id = ws_fk()
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(String(300))
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(12), default="open", index=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at = ts()


class Contact(Base):
    __tablename__ = "contacts"
    id = pk()
    workspace_id = ws_fk()
    name: Mapped[str] = mapped_column(String(200))
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    lead_status: Mapped[str | None] = mapped_column(String(24), nullable=True)
    created_at = ts()


class MemoryEntry(Base):
    __tablename__ = "memory_entries"
    id = pk()
    workspace_id = ws_fk()
    category: Mapped[str] = mapped_column(String(24), index=True)
    content: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(24), default="user")
    created_at = ts()
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class VoiceProfile(Base):
    __tablename__ = "voice_profiles"
    id = pk()
    workspace_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("workspaces.id", ondelete="CASCADE"), unique=True)
    name: Mapped[str] = mapped_column(String(80), default="Violet")
    reference_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    speed: Mapped[float] = mapped_column(Float, default=1.0)
    language: Mapped[str] = mapped_column(String(16), default="en")
    audio_format: Mapped[str] = mapped_column(String(8), default="mp3")
    greeting: Mapped[str] = mapped_column(String(500), default="Hello, I'm Violet. How can I help?")


class ProviderConfig(Base):
    """Non-secret provider selection only. API keys live in server environment variables."""
    __tablename__ = "provider_configs"
    id = pk()
    workspace_id = ws_fk()
    kind: Mapped[str] = mapped_column(String(8))  # llm | tts | stt
    provider: Mapped[str] = mapped_column(String(32))
    model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class Integration(Base):
    __tablename__ = "integrations"
    id = pk()
    workspace_id = ws_fk()
    kind: Mapped[str] = mapped_column(String(32))  # telephony | calendar | email
    provider: Mapped[str] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(24), default="not_connected")
    settings: Mapped[dict] = mapped_column(JSON, default=dict)  # non-secret metadata only


class ApprovalRequest(Base):
    __tablename__ = "approval_requests"
    id = pk()
    workspace_id = ws_fk()
    requested_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    action_type: Mapped[str] = mapped_column(String(48))
    summary: Mapped[str] = mapped_column(String(500))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(12), default="pending", index=True)
    decided_by: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at = ts()


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_ws_created", "workspace_id", "created_at"),)
    id = pk()
    workspace_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action: Mapped[str] = mapped_column(String(64))
    target_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    target_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    meta: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at = ts()


class UsageRecord(Base):
    __tablename__ = "usage_records"
    id = pk()
    workspace_id = ws_fk()
    kind: Mapped[str] = mapped_column(String(8))  # llm | tts | stt
    provider: Mapped[str] = mapped_column(String(32))
    model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    input_units: Mapped[int] = mapped_column(Integer, default=0)
    output_units: Mapped[int] = mapped_column(Integer, default=0)
    created_at = ts()


class KnowledgeDoc(Base):
    __tablename__ = "knowledge_docs"
    id = pk()
    workspace_id = ws_fk()
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)
    created_at = ts()
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class CalendarEvent(Base):
    __tablename__ = "calendar_events"
    __table_args__ = (Index("ix_cal_ws_start", "workspace_id", "starts_at"),)
    id = pk()
    workspace_id = ws_fk()
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(String(200))
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at = ts()


class Automation(Base):
    """A saved chat command (e.g. "show tasks") that runs every day at a local time in the owner's timezone."""
    __tablename__ = "automations"
    id = pk()
    workspace_id = ws_fk()
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(120))
    command: Mapped[str] = mapped_column(String(500))
    tz: Mapped[str] = mapped_column(String(64), default="UTC")
    hour: Mapped[int] = mapped_column(Integer, default=9)
    minute: Mapped[int] = mapped_column(Integer, default=0)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_result: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at = ts()


class Agent(Base):
    """A saved persona: a name plus standing instructions that start a chat with Violet."""
    __tablename__ = "agents"
    id = pk()
    workspace_id = ws_fk()
    created_by: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id"))
    name: Mapped[str] = mapped_column(String(80))
    instructions: Mapped[str] = mapped_column(Text)
    created_at = ts()
