import uuid
import asyncio
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update

from app.core.database import get_db
from app.models.document import Document, DocumentStatus
from app.models.user import User
from app.schemas.document import DocumentResponse, DocumentListResponse, SummaryResponse, ExtractionResponse
from app.services.storage_service import storage_service
from app.services.document_processor import document_processor
from app.services.llm_service import llm_service
from app.services.vector_store import vector_store_service
from app.dependencies import get_current_user, get_workspace_member

router = APIRouter(prefix="/workspaces/{workspace_id}/documents", tags=["Documents"])


@router.post("/upload", response_model=DocumentResponse, status_code=201)
async def upload_document(
    workspace_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)

    # Save file to storage
    storage_meta = await storage_service.save_upload(file, workspace_id)

    # Create document record
    doc = Document(
        workspace_id=workspace_id,
        uploaded_by=current_user.id,
        **storage_meta,
    )
    db.add(doc)
    await db.commit()
    await db.refresh(doc)

    # Process in background
    doc_id = doc.id
    background_tasks.add_task(_process_document_background, doc_id)

    return doc


async def _process_document_background(document_id: uuid.UUID):
    """Background task: process document after upload."""
    from app.core.database import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        await document_processor.process_document(document_id, db)


@router.get("/", response_model=DocumentListResponse)
async def list_documents(
    workspace_id: uuid.UUID,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    status: str = Query(None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)

    query = select(Document).where(
        Document.workspace_id == workspace_id,
        Document.is_deleted == False,
    )
    if status:
        query = query.where(Document.status == status)

    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar()

    query = query.order_by(Document.created_at.desc()).offset((page - 1) * size).limit(size)
    result = await db.execute(query)
    items = result.scalars().all()

    return DocumentListResponse(items=list(items), total=total, page=page, size=size)


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    workspace_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)
    result = await db.execute(
        select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id, Document.is_deleted == False)
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@router.delete("/{document_id}", status_code=204)
async def delete_document(
    workspace_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)
    result = await db.execute(
        select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id)
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    doc.is_deleted = True
    await db.commit()

    # Clean up vector store
    await vector_store_service.delete_document_points(str(workspace_id), str(document_id))


@router.get("/{document_id}/summary", response_model=SummaryResponse)
async def get_summary(
    workspace_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)
    result = await db.execute(
        select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id, Document.is_deleted == False)
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.status != DocumentStatus.ready:
        raise HTTPException(status_code=400, detail="Document is not ready yet")

    if not doc.summary:
        # Generate summary from chunks
        from app.models.document import DocumentChunk
        chunks_result = await db.execute(
            select(DocumentChunk).where(DocumentChunk.document_id == document_id).order_by(DocumentChunk.chunk_index)
        )
        chunks = chunks_result.scalars().all()
        text = "\n\n".join(c.content for c in chunks[:30])  # First 30 chunks
        summary = await llm_service.generate_summary(text)
        doc.summary = summary
        await db.commit()

    return SummaryResponse(document_id=document_id, summary=doc.summary, generated_at=doc.updated_at)


@router.get("/{document_id}/extract", response_model=ExtractionResponse)
async def extract_data(
    workspace_id: uuid.UUID,
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)
    result = await db.execute(
        select(Document).where(Document.id == document_id, Document.workspace_id == workspace_id, Document.is_deleted == False)
    )
    doc = result.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if doc.status != DocumentStatus.ready:
        raise HTTPException(status_code=400, detail="Document is not ready yet")

    if not doc.extracted_data:
        from app.models.document import DocumentChunk
        chunks_result = await db.execute(
            select(DocumentChunk).where(DocumentChunk.document_id == document_id).order_by(DocumentChunk.chunk_index)
        )
        chunks = chunks_result.scalars().all()
        text = "\n\n".join(c.content for c in chunks[:20])
        extracted = await llm_service.extract_structured_data(text)
        doc.extracted_data = extracted
        await db.commit()

    return ExtractionResponse(document_id=document_id, data=doc.extracted_data, generated_at=doc.updated_at)
