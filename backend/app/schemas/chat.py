from pydantic import BaseModel
from datetime import datetime
from typing import Optional
import uuid


class ConversationCreate(BaseModel):
    title: str = "New Conversation"
    document_ids: list[uuid.UUID] = []


class ConversationResponse(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    user_id: uuid.UUID
    title: str
    document_ids: list[uuid.UUID]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class MessageCreate(BaseModel):
    content: str
    document_ids: Optional[list[uuid.UUID]] = None  # Override conversation scope


class SourceChunk(BaseModel):
    document_id: uuid.UUID
    document_name: str
    chunk_id: str
    content: str
    page_number: Optional[int]
    score: float


class MessageResponse(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: str
    content: str
    sources: list[SourceChunk]
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationTitleUpdate(BaseModel):
    title: str
