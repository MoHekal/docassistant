from fastapi import APIRouter, Depends, HTTPException, status, Response, Cookie
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import Optional
import uuid

from app.core.database import get_db
from app.core.security import verify_password, get_password_hash, create_access_token, create_refresh_token, decode_token
from app.models.user import User, UserRole
from app.models.workspace import Workspace, WorkspaceMember, MemberRole
from app.schemas.auth import UserRegister, UserLogin, TokenResponse, RefreshRequest, UserResponse, UserUpdate
from app.dependencies import get_current_user

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slug_from_name(name: str) -> str:
    import re
    slug = re.sub(r'[^a-z0-9]+', '-', name.lower().strip()).strip('-')
    return f"{slug}-{str(uuid.uuid4())[:8]}"


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: UserRegister, response: Response, db: AsyncSession = Depends(get_db)):
    # Check if email exists
    result = await db.execute(select(User).where(User.email == payload.email))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email already registered")

    # Count users to determine if first user (super admin)
    from sqlalchemy import func
    count_result = await db.execute(select(func.count()).select_from(User))
    user_count = count_result.scalar()
    role = UserRole.super_admin if user_count == 0 else UserRole.member

    # Create user
    user = User(
        email=payload.email,
        hashed_password=get_password_hash(payload.password),
        full_name=payload.full_name,
        role=role,
        is_verified=True,
    )
    db.add(user)
    await db.flush()

    # Create default workspace for new user
    slug = _slug_from_name(f"{payload.full_name}'s Workspace")
    workspace = Workspace(
        name=f"{payload.full_name}'s Workspace",
        slug=slug,
        owner_id=user.id,
    )
    db.add(workspace)
    await db.flush()

    member = WorkspaceMember(workspace_id=workspace.id, user_id=user.id, role=MemberRole.admin)
    db.add(member)
    await db.commit()
    await db.refresh(user)

    # Set tokens in cookies
    access_token = create_access_token({"sub": str(user.id)})
    refresh_token = create_refresh_token({"sub": str(user.id)})
    response.set_cookie("access_token", access_token, httponly=True, samesite="lax", max_age=900)
    response.set_cookie("refresh_token", refresh_token, httponly=True, samesite="lax", max_age=604800)

    return user


@router.post("/login", response_model=TokenResponse)
async def login(payload: UserLogin, response: Response, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == payload.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is deactivated")

    access_token = create_access_token({"sub": str(user.id)})
    refresh_token = create_refresh_token({"sub": str(user.id)})

    response.set_cookie("access_token", access_token, httponly=True, samesite="lax", max_age=900)
    response.set_cookie("refresh_token", refresh_token, httponly=True, samesite="lax", max_age=604800)

    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(
    response: Response,
    refresh_token_cookie: Optional[str] = Cookie(default=None, alias="refresh_token"),
    payload: Optional[RefreshRequest] = None,
    db: AsyncSession = Depends(get_db),
):
    token = (refresh_token_cookie or (payload.refresh_token if payload else None))
    if not token:
        raise HTTPException(status_code=401, detail="No refresh token")

    data = decode_token(token)
    if not data or data.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    result = await db.execute(select(User).where(User.id == uuid.UUID(data["sub"])))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    new_access = create_access_token({"sub": str(user.id)})
    new_refresh = create_refresh_token({"sub": str(user.id)})
    response.set_cookie("access_token", new_access, httponly=True, samesite="lax", max_age=900)
    response.set_cookie("refresh_token", new_refresh, httponly=True, samesite="lax", max_age=604800)

    return TokenResponse(access_token=new_access, refresh_token=new_refresh)


@router.post("/logout")
async def logout(response: Response):
    response.delete_cookie("access_token")
    response.delete_cookie("refresh_token")
    return {"message": "Logged out successfully"}


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/me", response_model=UserResponse)
async def update_me(
    payload: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.full_name:
        current_user.full_name = payload.full_name
    if payload.avatar_url is not None:
        current_user.avatar_url = payload.avatar_url
    await db.commit()
    await db.refresh(current_user)
    return current_user
