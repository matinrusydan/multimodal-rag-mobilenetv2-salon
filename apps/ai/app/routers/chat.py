"""Chat router — RAG query via ChromaDB + Gemini (or local fallback)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.rag.rag_service import rag_service
from app.rag.reply_text import normalize_reply, public_sources
from app.config import settings
from app.rag.corpus_loader import CorpusError

router = APIRouter()


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    hairContext: dict | None = None
    hairFeatures: dict | None = None
    contextId: str | None = None


@router.post("/chat")
async def chat(req: ChatRequest) -> dict:
    if not req.message.strip():
        raise HTTPException(status_code=400, detail="Pesan tidak boleh kosong")

    try:
        result = await rag_service.answer(
            query=req.message.strip(),
            hair_context=req.hairContext,
            hair_features=req.hairFeatures,
            live_services=settings.rag_live_services,
        )
    except CorpusError:
        raise HTTPException(
            status_code=503,
            detail="Asisten sedang tidak bisa menjawab. Coba lagi sebentar lagi atau hubungi TIEN SALON.",
        ) from None

    return {
        "data": {
            "reply": normalize_reply(result["reply"]),
            "sources": public_sources(result["sources"]),
            "contextId": result["contextId"],
        }
    }
