import uuid
import re
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.core.database import get_db
from app.models.workspace import Workspace, WorkspaceMember, MemberRole
from app.models.user import User, UserRole
from app.models.document import Document
from app.schemas.workspace import (
    WorkspaceCreate, WorkspaceUpdate, WorkspaceResponse,
    WorkspaceMemberInvite, WorkspaceMemberResponse,
)
from app.dependencies import get_current_user

router = APIRouter(prefix="/workspaces", tags=["Workspaces"])


def _make_slug(name: str) -> str:
    slug = re.sub(r'[^a-z0-9]+', '-', name.lower().strip()).strip('-')
    return f"{slug}-{str(uuid.uuid4())[:8]}"


@router.post("/", response_model=WorkspaceResponse, status_code=201)
async def create_workspace(
    payload: WorkspaceCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    workspace = Workspace(
        name=payload.name,
        slug=_make_slug(payload.name),
        description=payload.description,
        owner_id=current_user.id,
    )
    db.add(workspace)
    await db.flush()
    member = WorkspaceMember(workspace_id=workspace.id, user_id=current_user.id, role=MemberRole.admin)
    db.add(member)
    await db.commit()
    await db.refresh(workspace)
    return await _enrich_workspace(workspace, db)


@router.get("/", response_model=list[WorkspaceResponse])
async def list_workspaces(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if current_user.role == UserRole.super_admin:
        result = await db.execute(select(Workspace))
    else:
        result = await db.execute(
            select(Workspace)
            .join(WorkspaceMember, WorkspaceMember.workspace_id == Workspace.id)
            .where(WorkspaceMember.user_id == current_user.id)
        )
    workspaces = result.scalars().all()
    return [await _enrich_workspace(w, db) for w in workspaces]


@router.get("/{workspace_id}", response_model=WorkspaceResponse)
async def get_workspace(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Workspace).where(Workspace.id == workspace_id))
    workspace = result.scalar_one_or_none()
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")
    return await _enrich_workspace(workspace, db)


@router.put("/{workspace_id}", response_model=WorkspaceResponse)
async def update_workspace(
    workspace_id: uuid.UUID,
    payload: WorkspaceUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Workspace).where(Workspace.id == workspace_id))
    workspace = result.scalar_one_or_none()
    if not workspace:
        raise HTTPException(status_code=404, detail="Workspace not found")
    if workspace.owner_id != current_user.id and current_user.role != UserRole.super_admin:
        raise HTTPException(status_code=403, detail="Not authorized")
    if payload.name:
        workspace.name = payload.name
    if payload.description is not None:
        workspace.description = payload.description
    if payload.logo_url is not None:
        workspace.logo_url = payload.logo_url
    if payload.settings is not None:
        workspace.settings = payload.settings
    await db.commit()
    await db.refresh(workspace)
    return await _enrich_workspace(workspace, db)


@router.get("/{workspace_id}/members", response_model=list[WorkspaceMemberResponse])
async def list_members(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(WorkspaceMember, User)
        .join(User, User.id == WorkspaceMember.user_id)
        .where(WorkspaceMember.workspace_id == workspace_id)
    )
    rows = result.all()
    return [
        WorkspaceMemberResponse(
            id=m.id, user_id=m.user_id, email=u.email,
            full_name=u.full_name, role=m.role.value, joined_at=m.joined_at,
        )
        for m, u in rows
    ]


@router.post("/{workspace_id}/members", response_model=WorkspaceMemberResponse, status_code=201)
async def invite_member(
    workspace_id: uuid.UUID,
    payload: WorkspaceMemberInvite,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_result = await db.execute(select(User).where(User.email == payload.email))
    user = user_result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    existing = await db.execute(
        select(WorkspaceMember).where(WorkspaceMember.workspace_id == workspace_id, WorkspaceMember.user_id == user.id)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="User is already a member")

    member = WorkspaceMember(workspace_id=workspace_id, user_id=user.id, role=payload.role)
    db.add(member)
    await db.commit()
    await db.refresh(member)
    return WorkspaceMemberResponse(id=member.id, user_id=user.id, email=user.email, full_name=user.full_name, role=member.role.value, joined_at=member.joined_at)


@router.delete("/{workspace_id}/members/{user_id}", status_code=204)
async def remove_member(
    workspace_id: uuid.UUID,
    user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(WorkspaceMember).where(WorkspaceMember.workspace_id == workspace_id, WorkspaceMember.user_id == user_id)
    )
    member = result.scalar_one_or_none()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    await db.delete(member)
    await db.commit()


async def _enrich_workspace(workspace: Workspace, db: AsyncSession) -> WorkspaceResponse:
    member_count = await db.execute(
        select(func.count()).where(WorkspaceMember.workspace_id == workspace.id)
    )
    doc_count = await db.execute(
        select(func.count()).where(Document.workspace_id == workspace.id, Document.is_deleted == False)
    )
    return WorkspaceResponse(
        id=workspace.id, name=workspace.name, slug=workspace.slug,
        description=workspace.description, owner_id=workspace.owner_id,
        logo_url=workspace.logo_url, settings=workspace.settings,
        member_count=member_count.scalar() or 0,
        document_count=doc_count.scalar() or 0,
        created_at=workspace.created_at, updated_at=workspace.updated_at,
    )
