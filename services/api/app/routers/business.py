import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from ..deps import Ctx, manager, reader, writer
from ..models import Contact, KnowledgeDoc

router = APIRouter(tags=["business"])


class DocIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=50000)


class ContactIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=40)
    notes: str | None = Field(default=None, max_length=4000)
    lead_status: str | None = Field(default=None, pattern=r"^(new|qualified|follow_up|won|lost)$")


class ContactPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=40)
    notes: str | None = Field(default=None, max_length=4000)
    lead_status: str | None = Field(default=None, pattern=r"^(new|qualified|follow_up|won|lost)$")


def _d(d): return {"id": str(d.id), "title": d.title, "content": d.content, "updated_at": d.updated_at.isoformat()}
def _c(c): return {"id": str(c.id), "name": c.name, "email": c.email, "phone": c.phone, "notes": c.notes, "lead_status": c.lead_status}


def _biz(ctx: Ctx) -> Ctx:
    if ctx.workspace.kind != "business":
        raise HTTPException(400, "Knowledge base exists only in business workspaces")
    return ctx


def _owned(ctx: Ctx, model, rid: uuid.UUID, label: str):
    o = ctx.db.get(model, rid)
    if not o or o.workspace_id != ctx.workspace.id:
        raise HTTPException(404, f"{label} not found")
    return o


@router.get("/knowledge")
def list_docs(ctx: Ctx = Depends(reader)):
    _biz(ctx)
    return [_d(d) for d in ctx.db.scalars(select(KnowledgeDoc).where(KnowledgeDoc.workspace_id == ctx.workspace.id).order_by(KnowledgeDoc.updated_at.desc()))]


@router.post("/knowledge", status_code=201)
def create_doc(body: DocIn, ctx: Ctx = Depends(manager)):
    _biz(ctx)
    d = KnowledgeDoc(workspace_id=ctx.workspace.id, **body.model_dump())
    ctx.db.add(d); ctx.db.flush(); ctx.audit("knowledge.created", "knowledge", d.id); ctx.db.commit()
    return _d(d)


@router.put("/knowledge/{rid}")
def update_doc(rid: uuid.UUID, body: DocIn, ctx: Ctx = Depends(manager)):
    _biz(ctx)
    d = _owned(ctx, KnowledgeDoc, rid, "Document")
    d.title, d.content, d.updated_at = body.title, body.content, datetime.now(timezone.utc)
    ctx.audit("knowledge.updated", "knowledge", d.id); ctx.db.commit()
    return _d(d)


@router.delete("/knowledge/{rid}", status_code=204)
def delete_doc(rid: uuid.UUID, ctx: Ctx = Depends(manager)):
    _biz(ctx)
    d = _owned(ctx, KnowledgeDoc, rid, "Document")
    ctx.db.delete(d); ctx.audit("knowledge.deleted", "knowledge", rid); ctx.db.commit()


@router.get("/contacts")
def list_contacts(ctx: Ctx = Depends(reader)):
    return [_c(c) for c in ctx.db.scalars(select(Contact).where(Contact.workspace_id == ctx.workspace.id).order_by(Contact.created_at.desc()).limit(500))]


@router.post("/contacts", status_code=201)
def create_contact(body: ContactIn, ctx: Ctx = Depends(writer)):
    c = Contact(workspace_id=ctx.workspace.id, **body.model_dump())
    ctx.db.add(c); ctx.db.flush(); ctx.audit("contact.created", "contact", c.id); ctx.db.commit()
    return _c(c)


@router.patch("/contacts/{rid}")
def update_contact(rid: uuid.UUID, body: ContactPatch, ctx: Ctx = Depends(writer)):
    c = _owned(ctx, Contact, rid, "Contact")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    ctx.audit("contact.updated", "contact", c.id); ctx.db.commit()
    return _c(c)


@router.delete("/contacts/{rid}", status_code=204)
def delete_contact(rid: uuid.UUID, ctx: Ctx = Depends(writer)):
    c = _owned(ctx, Contact, rid, "Contact")
    ctx.db.delete(c); ctx.audit("contact.deleted", "contact", rid); ctx.db.commit()
