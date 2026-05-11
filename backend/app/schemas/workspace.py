from pydantic import BaseModel, field_validator
from datetime import datetime
from typing import Optional
import uuid
import re


class WorkspaceCreate(BaseModel):
    name: str
    description: Optional[str] = None

    @field_validator("name")
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Workspace name cannot be empty")
        return v.strip()


class WorkspaceUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    logo_url: Optional[str] = None
    settings: Optional[dict] = None


class WorkspaceMemberInvite(BaseModel):
    email: str
    role: str = "member"


class WorkspaceMemberResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    email: str
    full_name: str
    role: str
    joined_at: datetime


class WorkspaceResponse(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    description: Optional[str]
    owner_id: uuid.UUID
    logo_url: Optional[str]
    settings: dict
    member_count: int
    document_count: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
