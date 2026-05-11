import json
import uuid
from typing import AsyncGenerator, Optional
import structlog
from app.core.config import settings
from app.services.embedding_service import embedding_service
from app.services.vector_store import vector_store_service

log = structlog.get_logger()

SYSTEM_PROMPT = """You are an expert document analyst AI assistant. You help users understand, 
analyze, and extract information from their documents.

When answering questions:
1. Base your answers strictly on the provided document context
2. Cite specific sections using [Source: Document Name, Page X] format
3. If the answer isn't in the context, say so clearly
4. Be concise but thorough
5. For legal/contract documents, highlight key terms, dates, and parties
6. Format your response with markdown when helpful"""

SUMMARY_PROMPT = """Please provide a comprehensive summary of the following document content. Include:
1. **Document Type**: What kind of document is this?
2. **Key Points**: Main topics or arguments (bullet points)
3. **Important Details**: Dates, parties, amounts, deadlines, or other critical facts
4. **Conclusions**: Key takeaways or outcomes

Document content:
{content}"""

EXTRACTION_PROMPT = """Extract structured information from this document and return ONLY valid JSON.
Extract these fields if present (use null for missing fields):
{{
  "document_type": "contract|invoice|report|agreement|legal|other",
  "parties": ["list of parties/entities mentioned"],
  "dates": {{"effective_date": null, "expiry_date": null, "signed_date": null}},
  "amounts": ["monetary amounts with currency"],
  "key_clauses": ["important clauses or terms"],
  "obligations": ["commitments or requirements"],
  "contact_info": {{"emails": [], "phones": [], "addresses": []}},
  "summary_one_line": "one sentence summary"
}}

Document content:
{content}"""


class LLMService:
    def __init__(self):
        self._openai_client = None

    async def _get_openai(self):
        if self._openai_client is None:
            from openai import AsyncOpenAI
            self._openai_client = AsyncOpenAI(api_key=settings.OPENAI_API_KEY)
        return self._openai_client

    async def stream_rag_response(
        self,
        query: str,
        workspace_id: str,
        document_ids: Optional[list[str]] = None,
        conversation_history: Optional[list[dict]] = None,
    ) -> AsyncGenerator[str, None]:
        """RAG pipeline: retrieve relevant chunks → build context → stream LLM response."""
        # 1. Embed the query
        query_vector = await embedding_service.embed_query(query)

        # 2. Search vector store
        results = await vector_store_service.search(
            workspace_id=workspace_id,
            query_vector=query_vector,
            top_k=settings.TOP_K_RESULTS,
            document_ids=document_ids,
        )

        # 3. Build context from results
        context_parts = []
        sources = []
        for r in results:
            context_parts.append(
                f"[Source: {r['doc_name']}, Page {r.get('page_number', 'N/A')}]\n{r['content']}"
            )
            sources.append(r)

        context = "\n\n---\n\n".join(context_parts)

        context_message = f"""Use the following document excerpts to answer the question.

DOCUMENT CONTEXT:
{context}

QUESTION: {query}"""

        # 4. Build messages
        messages = [{"role": "system", "content": SYSTEM_PROMPT}]
        if conversation_history:
            messages.extend(conversation_history[-6:])  # Last 3 exchanges
        messages.append({"role": "user", "content": context_message})

        # 5. Stream response
        if settings.LLM_PROVIDER == "openai":
            async for chunk in self._stream_openai(messages):
                yield chunk
        else:
            async for chunk in self._stream_ollama(messages):
                yield chunk

        # Yield sources as a special JSON marker at the end
        yield f"\n\n__SOURCES__{json.dumps(sources)}"

    async def _stream_openai(self, messages: list[dict]) -> AsyncGenerator[str, None]:
        client = await self._get_openai()
        stream = await client.chat.completions.create(
            model=settings.OPENAI_MODEL,
            messages=messages,
            stream=True,
            max_tokens=2048,
            temperature=0.1,
        )
        async for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                yield delta

    async def _stream_ollama(self, messages: list[dict]) -> AsyncGenerator[str, None]:
        import httpx
        async with httpx.AsyncClient(timeout=120.0) as client:
            async with client.stream(
                "POST",
                f"{settings.OLLAMA_URL}/api/chat",
                json={"model": settings.OLLAMA_MODEL, "messages": messages, "stream": True},
            ) as response:
                async for line in response.aiter_lines():
                    if line:
                        data = json.loads(line)
                        if content := data.get("message", {}).get("content"):
                            yield content

    async def generate_summary(self, document_text: str) -> str:
        """Generate an AI summary for a document."""
        # Truncate if too long
        max_chars = 60000
        if len(document_text) > max_chars:
            document_text = document_text[:max_chars] + "\n\n[Document truncated for summary]"

        prompt = SUMMARY_PROMPT.format(content=document_text)

        if settings.LLM_PROVIDER == "openai":
            client = await self._get_openai()
            response = await client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                messages=[
                    {"role": "system", "content": "You are an expert document analyst."},
                    {"role": "user", "content": prompt},
                ],
                max_tokens=1024,
                temperature=0.2,
            )
            return response.choices[0].message.content
        else:
            import httpx
            async with httpx.AsyncClient(timeout=120.0) as client:
                resp = await client.post(
                    f"{settings.OLLAMA_URL}/api/generate",
                    json={"model": settings.OLLAMA_MODEL, "prompt": prompt, "stream": False},
                )
                return resp.json()["response"]

    async def extract_structured_data(self, document_text: str) -> dict:
        """Extract structured JSON data from a document."""
        max_chars = 40000
        if len(document_text) > max_chars:
            document_text = document_text[:max_chars]

        prompt = EXTRACTION_PROMPT.format(content=document_text)

        if settings.LLM_PROVIDER == "openai":
            client = await self._get_openai()
            response = await client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                messages=[{"role": "user", "content": prompt}],
                response_format={"type": "json_object"},
                max_tokens=1024,
                temperature=0,
            )
            return json.loads(response.choices[0].message.content)
        else:
            import httpx
            async with httpx.AsyncClient(timeout=120.0) as client:
                resp = await client.post(
                    f"{settings.OLLAMA_URL}/api/generate",
                    json={"model": settings.OLLAMA_MODEL, "prompt": prompt, "stream": False},
                )
                text = resp.json()["response"]
                # Extract JSON from response
                start = text.find("{")
                end = text.rfind("}") + 1
                return json.loads(text[start:end])


llm_service = LLMService()
