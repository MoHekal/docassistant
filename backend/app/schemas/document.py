from pydantic import BaseModel
from datetime import datetime
from typing import Optional, Any
import uuid


class DocumentResponse(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID
    filename: str
    original_name: str
    file_size: int
    mime_type: str
    status: str
    page_count: Optional[int]
    word_count: Optional[int]
    chunk_count: Optional[int]
    summary: Optional[str]
    extracted_data: Optional[dict[str, Any]]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DocumentListResponse(BaseModel):
    items: list[DocumentResponse]
    total: int
    page: int
    size: int


class SummaryResponse(BaseModel):
    document_id: uuid.UUID
    summary: str
    generated_at: datetime


class ExtractionResponse(BaseModel):
    document_id: uuid.UUID
    data: dict[str, Any]
    generated_at: datetime
