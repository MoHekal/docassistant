import uuid
import json
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update

from app.core.database import get_db
from app.models.conversation import Conversation, Message, MessageRole
from app.models.user import User
from app.schemas.chat import (
    ConversationCreate, ConversationResponse, MessageCreate,
    MessageResponse, ConversationTitleUpdate,
)
from app.services.llm_service import llm_service
from app.dependencies import get_current_user, get_workspace_member

router = APIRouter(prefix="/workspaces/{workspace_id}/chat", tags=["Chat"])


@router.post("/conversations", response_model=ConversationResponse, status_code=201)
async def create_conversation(
    workspace_id: uuid.UUID,
    payload: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)
    conv = Conversation(
        workspace_id=workspace_id,
        user_id=current_user.id,
        title=payload.title,
        document_ids=[str(did) for did in payload.document_ids],
    )
    db.add(conv)
    await db.commit()
    await db.refresh(conv)
    return conv


@router.get("/conversations", response_model=list[ConversationResponse])
async def list_conversations(
    workspace_id: uuid.UUID,
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await get_workspace_member(workspace_id, current_user, db)
    result = await db.execute(
        select(Conversation)
        .where(
            Conversation.workspace_id == workspace_id,
            Conversation.user_id == current_user.id,
            Conversation.is_deleted == False,
        )
        .order_by(Conversation.updated_at.desc())
        .offset((page - 1) * size).limit(size)
    )
    return result.scalars().all()


@router.put("/conversations/{conversation_id}", response_model=ConversationResponse)
async def update_conversation_title(
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    payload: ConversationTitleUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
    )
    conv = result.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    conv.title = payload.title
    await db.commit()
    await db.refresh(conv)
    return conv


@router.delete("/conversations/{conversation_id}", status_code=204)
async def delete_conversation(
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
    )
    conv = result.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    conv.is_deleted = True
    await db.commit()


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageResponse])
async def get_messages(
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.workspace_id == workspace_id)
    )
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Conversation not found")
    msgs = await db.execute(
        select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at)
    )
    return msgs.scalars().all()


@router.post("/conversations/{conversation_id}/messages")
async def send_message(
    workspace_id: uuid.UUID,
    conversation_id: uuid.UUID,
    payload: MessageCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.workspace_id == workspace_id)
    )
    conv = result.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")

    # Save user message
    user_msg = Message(conversation_id=conversation_id, role=MessageRole.user, content=payload.content)
    db.add(user_msg)
    await db.commit()

    # Build history
    hist_result = await db.execute(
        select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at).limit(20)
    )
    history = [
        {"role": m.role.value, "content": m.content}
        for m in hist_result.scalars().all()
        if m.id != user_msg.id
    ]

    doc_ids = [str(did) for did in payload.document_ids] if payload.document_ids else conv.document_ids

    async def sse_generator():
        full_response = ""
        sources = []
        async for chunk in llm_service.stream_rag_response(
            query=payload.content,
            workspace_id=str(workspace_id),
            document_ids=doc_ids if doc_ids else None,
            conversation_history=history,
        ):
            if chunk.startswith("\n\n__SOURCES__"):
                sources_json = chunk.replace("\n\n__SOURCES__", "")
                try:
                    sources = json.loads(sources_json)
                except Exception:
                    sources = []
                yield f"event: sources\ndata: {sources_json}\n\n"
            else:
                full_response += chunk
                yield f"data: {json.dumps({'content': chunk})}\n\n"

        from app.core.database import AsyncSessionLocal
        async with AsyncSessionLocal() as save_db:
            asst_msg = Message(
                conversation_id=conversation_id,
                role=MessageRole.assistant,
                content=full_response,
                sources=sources,
            )
            save_db.add(asst_msg)
            if conv.title == "New Conversation":
                short = payload.content[:60] + ("..." if len(payload.content) > 60 else "")
                await save_db.execute(
                    update(Conversation).where(Conversation.id == conversation_id).values(title=short)
                )
            await save_db.commit()

        yield f"event: done\ndata: {{}}\n\n"

    return StreamingResponse(sse_generator(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
