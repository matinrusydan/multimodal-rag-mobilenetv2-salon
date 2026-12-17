"""Router kelola dokumen .md RAG + re-ingest ke ChromaDB.

Guard: token internal (X-Internal-Token). Hanya file .md di folder knowledge.
"""

from __future__ import annotations

import asyncio
import re
from pathlib import Path

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from app.config import settings

router = APIRouter()

KNOWLEDGE_DIR = settings.rag_knowledge_dir
_SAFE_NAME = re.compile(r"^[a-zA-Z0-9._-]+\.md$")


def _check_token(token: str | None) -> None:
    if settings.agent_internal_token and token != settings.agent_internal_token:
        raise HTTPException(status_code=401, detail="Token internal tidak valid")


def _bm25_maintenance_enabled() -> bool:
    return settings.rag_retrieval_provider in {"bm25", "bm25_source_balanced"}


def _require_legacy_maintenance() -> None:
    if not settings.legacy_maintenance_enabled:
        raise HTTPException(
            status_code=503,
            detail="Fitur belum tersedia pada profil RAG ini. Perubahan dokumen tidak "
            "memperbarui korpus runtime tervalidasi secara otomatis.",
        )


def _safe_path(name: str) -> Path:
    if not _SAFE_NAME.match(name):
        raise HTTPException(
            status_code=400, detail="Nama file tidak valid (harus *.md)"
        )
    p = (KNOWLEDGE_DIR / name).resolve()
    if KNOWLEDGE_DIR.resolve() not in p.parents and p.parent != KNOWLEDGE_DIR.resolve():
        raise HTTPException(status_code=400, detail="Path tidak diizinkan")
    return p


class KnowledgeDoc(BaseModel):
    content: str = Field(default="")


@router.get("/knowledge")
async def list_knowledge(x_internal_token: str | None = Header(default=None)) -> dict:
    _check_token(x_internal_token)
    KNOWLEDGE_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(KNOWLEDGE_DIR.glob("*.md"))
    items = [{"name": f.name, "size": f.stat().st_size} for f in files]
    return {"data": items}


@router.get("/knowledge/{name}")
async def get_knowledge(
    name: str, x_internal_token: str | None = Header(default=None)
) -> dict:
    _check_token(x_internal_token)
    p = _safe_path(name)
    if not p.exists():
        raise HTTPException(status_code=404, detail="File tidak ditemukan")
    return {"data": {"name": name, "content": p.read_text(encoding="utf-8")}}


@router.put("/knowledge/{name}")
async def put_knowledge(
    name: str,
    doc: KnowledgeDoc,
    x_internal_token: str | None = Header(default=None),
) -> dict:
    _check_token(x_internal_token)
    p = _safe_path(name)
    KNOWLEDGE_DIR.mkdir(parents=True, exist_ok=True)
    p.write_text(doc.content, encoding="utf-8")
    return {"data": {"name": name, "saved": True}}


@router.delete("/knowledge/{name}")
async def delete_knowledge(
    name: str, x_internal_token: str | None = Header(default=None)
) -> dict:
    _check_token(x_internal_token)
    p = _safe_path(name)
    if p.exists():
        p.unlink()
        if _bm25_maintenance_enabled():
            from app.rag.bm25_knowledge import INDEX_FILENAME, reindex_bm25_knowledge

            if (KNOWLEDGE_DIR / INDEX_FILENAME).is_file():
                reindex_bm25_knowledge(KNOWLEDGE_DIR)
    return {"data": {"name": name, "deleted": True}}


@router.post("/rag/reingest")
async def reingest(x_internal_token: str | None = Header(default=None)) -> dict:
    _check_token(x_internal_token)
    if _bm25_maintenance_enabled():
        from app.rag.bm25_knowledge import reindex_bm25_knowledge

        summaries = reindex_bm25_knowledge(KNOWLEDGE_DIR)
        chunks = sum(int(s.get("inserted", 0)) for s in summaries)
        return {
            "data": {"files": len(summaries), "chunks": chunks, "summaries": summaries}
        }

    _require_legacy_maintenance()
    from app.rag.ingest import plan_ingest

    summaries = plan_ingest(settings.rag_knowledge_dir, force=False)
    return {"data": {"files": len(summaries), "summaries": summaries}}


@router.post("/settings/invalidate")
async def invalidate_settings_cache(
    x_internal_token: str | None = Header(default=None),
) -> dict:
    """Bersihkan cache settings_loader setelah admin mengubah pengaturan."""
    _check_token(x_internal_token)
    from app.settings_loader import invalidate

    invalidate()
    return {"data": {"invalidated": True}}


class CrawlRequest(BaseModel):
    targets: list[str] = Field(default_factory=list)
    reingest: bool = True


@router.post("/crawl")
async def crawl(
    req: CrawlRequest, x_internal_token: str | None = Header(default=None)
) -> dict:
    """Jalankan crawl tips dari target URL (default dari setting DB)."""
    _check_token(x_internal_token)
    if _bm25_maintenance_enabled():
        from app.crawler.http_crawl import crawl_urls
        from app.rag.bm25_knowledge import reindex_bm25_knowledge
        from app.settings_loader import crawl_targets

        targets = [t.strip() for t in req.targets if t.strip()]
        if not targets:
            targets = await asyncio.to_thread(crawl_targets)

        report = await crawl_urls(targets=targets, output_dir=KNOWLEDGE_DIR)
        ingested = 0
        if req.reingest:
            plan = reindex_bm25_knowledge(KNOWLEDGE_DIR)
            ingested = sum(int(s.get("inserted", 0)) for s in plan)

        return {
            "data": {
                "crawled": len(report["crawled"]),
                "ingested": ingested,
                "files": [s["file"] for s in report["crawled"]],
                "skipped": report["skipped"],
            }
        }

    _require_legacy_maintenance()
    from app.crawler.crawl_tips import crawl_tips

    targets = [t for t in req.targets if t.strip()]
    summaries = await crawl_tips(targets=targets or None, use_stealth=True)

    ingested = 0
    if req.reingest:
        from app.rag.ingest import plan_ingest

        plan = plan_ingest(settings.rag_knowledge_dir, force=False)
        ingested = sum(s.get("inserted", 0) for s in plan)

    return {
        "data": {
            "crawled": len(summaries),
            "ingested": ingested,
            "files": [s.get("file") for s in summaries],
        }
    }
