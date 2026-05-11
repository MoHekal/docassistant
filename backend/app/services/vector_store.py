import uuid
from typing import Optional
import structlog
from qdrant_client import AsyncQdrantClient
from qdrant_client.models import (
    Distance,
    VectorParams,
    PointStruct,
    Filter,
    FieldCondition,
    MatchValue,
    SearchRequest,
)
from app.core.config import settings
from app.services.embedding_service import embedding_service

log = structlog.get_logger()


class VectorStoreService:
    def __init__(self):
        self._client: Optional[AsyncQdrantClient] = None

    async def get_client(self) -> AsyncQdrantClient:
        if self._client is None:
            self._client = AsyncQdrantClient(url=settings.QDRANT_URL)
        return self._client

    def _collection_name(self, workspace_id: str) -> str:
        return f"{settings.QDRANT_COLLECTION_PREFIX}{workspace_id.replace('-', '_')}"

    async def ensure_collection(self, workspace_id: str):
        """Create Qdrant collection for a workspace if it doesn't exist."""
        client = await self.get_client()
        collection_name = self._collection_name(workspace_id)
        existing = await client.get_collections()
        existing_names = [c.name for c in existing.collections]

        if collection_name not in existing_names:
            vector_size = embedding_service.get_vector_size()
            await client.create_collection(
                collection_name=collection_name,
                vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
            )
            log.info("Created Qdrant collection", collection=collection_name)

    async def upsert_points(self, workspace_id: str, points: list[dict]):
        """Store embedding vectors in Qdrant."""
        await self.ensure_collection(workspace_id)
        client = await self.get_client()
        collection_name = self._collection_name(workspace_id)

        qdrant_points = [
            PointStruct(
                id=p["id"],
                vector=p["vector"],
                payload=p["payload"],
            )
            for p in points
        ]
        await client.upsert(collection_name=collection_name, points=qdrant_points)

    async def search(
        self,
        workspace_id: str,
        query_vector: list[float],
        top_k: int = 6,
        document_ids: Optional[list[str]] = None,
    ) -> list[dict]:
        """Semantic search within a workspace, optionally filtered to specific documents."""
        await self.ensure_collection(workspace_id)
        client = await self.get_client()
        collection_name = self._collection_name(workspace_id)

        query_filter = None
        if document_ids:
            query_filter = Filter(
                must=[
                    FieldCondition(
                        key="document_id",
                        match=MatchValue(value=doc_id),
                    )
                    for doc_id in document_ids
                ]
            ) if len(document_ids) == 1 else Filter(
                should=[
                    FieldCondition(key="document_id", match=MatchValue(value=doc_id))
                    for doc_id in document_ids
                ]
            )

        results = await client.search(
            collection_name=collection_name,
            query_vector=query_vector,
            limit=top_k,
            query_filter=query_filter,
            with_payload=True,
        )

        return [
            {
                "id": str(r.id),
                "score": r.score,
                "document_id": r.payload.get("document_id"),
                "workspace_id": r.payload.get("workspace_id"),
                "chunk_index": r.payload.get("chunk_index"),
                "page_number": r.payload.get("page_number"),
                "content": r.payload.get("content"),
                "doc_name": r.payload.get("doc_name"),
            }
            for r in results
        ]

    async def delete_document_points(self, workspace_id: str, document_id: str):
        """Remove all vectors for a specific document."""
        client = await self.get_client()
        collection_name = self._collection_name(workspace_id)
        await client.delete(
            collection_name=collection_name,
            points_selector=Filter(
                must=[FieldCondition(key="document_id", match=MatchValue(value=document_id))]
            ),
        )


vector_store_service = VectorStoreService()
