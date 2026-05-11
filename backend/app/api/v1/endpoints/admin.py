import uuid
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update

from app.core.database import get_db
from app.models.user import User, UserRole
from app.models.workspace import Workspace, WorkspaceMember
from app.models.document import Document
from app.models.conversation import Conversation, Message
from app.schemas.auth import UserResponse
from app.dependencies import require_super_admin

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/users", response_model=list[UserResponse])
async def list_all_users(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=200),
    search: str = Query(None),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    query = select(User)
    if search:
        query = query.where(
            (User.email.ilike(f"%{search}%")) | (User.full_name.ilike(f"%{search}%"))
        )
    result = await db.execute(query.offset((page - 1) * size).limit(size))
    return result.scalars().all()


@router.put("/users/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: uuid.UUID,
    role: str = None,
    is_active: bool = None,
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="User not found")
    if role:
        user.role = role
    if is_active is not None:
        user.is_active = is_active
    await db.commit()
    await db.refresh(user)
    return user


@router.get("/analytics")
async def get_analytics(
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    total_users = await db.execute(select(func.count()).select_from(User))
    total_workspaces = await db.execute(select(func.count()).select_from(Workspace))
    total_docs = await db.execute(select(func.count()).select_from(Document).where(Document.is_deleted == False))
    total_conversations = await db.execute(select(func.count()).select_from(Conversation).where(Conversation.is_deleted == False))
    total_messages = await db.execute(select(func.count()).select_from(Message))
    ready_docs = await db.execute(select(func.count()).select_from(Document).where(Document.status == "ready"))

    return {
        "total_users": total_users.scalar(),
        "total_workspaces": total_workspaces.scalar(),
        "total_documents": total_docs.scalar(),
        "ready_documents": ready_docs.scalar(),
        "total_conversations": total_conversations.scalar(),
        "total_messages": total_messages.scalar(),
    }


@router.get("/documents")
async def list_all_documents(
    page: int = Query(1, ge=1),
    size: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    _: User = Depends(require_super_admin),
):
    result = await db.execute(
        select(Document).where(Document.is_deleted == False)
        .order_by(Document.created_at.desc())
        .offset((page - 1) * size).limit(size)
    )
    return result.scalars().all()
