import uuid
import asyncio
from pathlib import Path
from typing import AsyncGenerator
import fitz  # PyMuPDF
import pdfplumber
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
import structlog

from app.models.document import Document, DocumentChunk, DocumentStatus
from app.core.config import settings
from app.services.embedding_service import embedding_service
from app.services.vector_store import vector_store_service

log = structlog.get_logger()


class DocumentProcessor:
    def __init__(self):
        self.splitter = RecursiveCharacterTextSplitter(
            chunk_size=settings.CHUNK_SIZE,
            chunk_overlap=settings.CHUNK_OVERLAP,
            separators=["\n\n", "\n", " ", ""],
        )

    async def process_document(self, document_id: uuid.UUID, db: AsyncSession):
        """Full async pipeline: parse → chunk → embed → store in vector DB."""
        # Mark as processing
        await db.execute(
            update(Document)
            .where(Document.id == document_id)
            .values(status=DocumentStatus.processing)
        )
        await db.commit()

        try:
            result = await db.execute(select(Document).where(Document.id == document_id))
            doc = result.scalar_one_or_none()
            if not doc:
                raise ValueError(f"Document {document_id} not found")

            log.info("Processing document", doc_id=str(document_id), name=doc.original_name)

            # Step 1: Extract text
            pages = await self._extract_text(doc.file_path, doc.mime_type)
            full_text = "\n\n".join(p["text"] for p in pages)

            # Step 2: Chunk text
            chunks = self._chunk_text(pages)
            log.info("Chunked document", chunks=len(chunks))

            # Step 3: Embed chunks
            texts = [c["content"] for c in chunks]
            embeddings = await embedding_service.embed_texts(texts)

            # Step 4: Store chunks in PostgreSQL
            db_chunks = []
            for i, (chunk, embedding) in enumerate(zip(chunks, embeddings)):
                db_chunk = DocumentChunk(
                    document_id=document_id,
                    content=chunk["content"],
                    chunk_index=i,
                    page_number=chunk.get("page_number"),
                    chunk_metadata={"char_count": len(chunk["content"])},
                )
                db_chunks.append(db_chunk)

            db.add_all(db_chunks)
            await db.flush()  # Get IDs

            # Step 5: Store in Qdrant
            points = [
                {
                    "id": str(db_chunk.id),
                    "vector": embedding,
                    "payload": {
                        "document_id": str(document_id),
                        "workspace_id": str(doc.workspace_id),
                        "chunk_index": db_chunk.chunk_index,
                        "page_number": db_chunk.page_number,
                        "content": db_chunk.content,
                        "doc_name": doc.original_name,
                    },
                }
                for db_chunk, embedding in zip(db_chunks, embeddings)
            ]
            await vector_store_service.upsert_points(str(doc.workspace_id), points)

            # Step 6: Update document stats
            word_count = len(full_text.split())
            await db.execute(
                update(Document)
                .where(Document.id == document_id)
                .values(
                    status=DocumentStatus.ready,
                    page_count=len(pages),
                    word_count=word_count,
                    chunk_count=len(chunks),
                )
            )
            await db.commit()
            log.info("Document processing complete", doc_id=str(document_id))

        except Exception as e:
            log.error("Document processing failed", doc_id=str(document_id), error=str(e))
            await db.execute(
                update(Document)
                .where(Document.id == document_id)
                .values(status=DocumentStatus.failed, error_message=str(e))
            )
            await db.commit()
            raise

    async def _extract_text(self, file_path: str, mime_type: str) -> list[dict]:
        """Extract text page by page from a document."""
        loop = asyncio.get_event_loop()
        return await loop.run_in_executor(None, self._extract_text_sync, file_path, mime_type)

    def _extract_text_sync(self, file_path: str, mime_type: str) -> list[dict]:
        pages = []
        if mime_type == "application/pdf":
            doc = fitz.open(file_path)
            for page_num, page in enumerate(doc, start=1):
                text = page.get_text("text").strip()
                if text:
                    pages.append({"text": text, "page_number": page_num})
            doc.close()
        elif mime_type in ("text/plain", "text/markdown"):
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                content = f.read()
            pages = [{"text": content, "page_number": 1}]
        return pages

    def _chunk_text(self, pages: list[dict]) -> list[dict]:
        chunks = []
        for page in pages:
            page_chunks = self.splitter.split_text(page["text"])
            for chunk_text in page_chunks:
                if chunk_text.strip():
                    chunks.append({
                        "content": chunk_text.strip(),
                        "page_number": page.get("page_number"),
                    })
        return chunks


document_processor = DocumentProcessor()
