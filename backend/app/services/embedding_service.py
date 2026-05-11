import asyncio
from typing import Optional
import structlog
from app.core.config import settings

log = structlog.get_logger()


class EmbeddingService:
    def __init__(self):
        self._client = None

    async def _get_openai_client(self):
        if self._client is None:
            from openai import AsyncOpenAI
            self._client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        return self._client

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        """Embed a list of texts, batched to avoid rate limits."""
        if not texts:
            return []

        if settings.LLM_PROVIDER == "openai":
            return await self._embed_openai(texts)
        else:
            return await self._embed_ollama(texts)

    async def embed_query(self, query: str) -> list[float]:
        results = await self.embed_texts([query])
        return results[0]

    async def _embed_openai(self, texts: list[str]) -> list[list[float]]:
        client = await self._get_openai_client()
        # Batch in groups of 100 to respect rate limits
        BATCH_SIZE = 100
        all_embeddings = []
        for i in range(0, len(texts), BATCH_SIZE):
            batch = texts[i:i + BATCH_SIZE]
            response = await client.embeddings.create(
                model=settings.OPENAI_EMBEDDING_MODEL,
                input=batch,
            )
            batch_embeddings = [item.embedding for item in response.data]
            all_embeddings.extend(batch_embeddings)
            if i + BATCH_SIZE < len(texts):
                await asyncio.sleep(0.5)  # Rate limit buffer
        return all_embeddings

    async def _embed_ollama(self, texts: list[str]) -> list[list[float]]:
        import httpx
        embeddings = []
        async with httpx.AsyncClient(timeout=60.0) as client:
            for text in texts:
                resp = await client.post(
                    f"{settings.OLLAMA_URL}/api/embeddings",
                    json={"model": settings.OLLAMA_EMBEDDING_MODEL, "prompt": text},
                )
                resp.raise_for_status()
                embeddings.append(resp.json()["embedding"])
        return embeddings

    def get_vector_size(self) -> int:
        if settings.LLM_PROVIDER == "openai":
            # text-embedding-3-small = 1536, text-embedding-ada-002 = 1536
            return 1536
        return 768  # nomic-embed-text


embedding_service = EmbeddingService()
