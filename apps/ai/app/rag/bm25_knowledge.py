"""Persistent BM25 markdown indexer for admin-managed and crawled knowledge."""

from __future__ import annotations

import hashlib
import json
import logging
import os
from pathlib import Path
import re
import tempfile
from typing import Any

from app.config import settings
from app.rag.chunker import chunk_markdown

logger = logging.getLogger(__name__)

INDEX_FILENAME = ".bm25-index.json"

LEGACY_TOPIC_MAP: dict[str, str] = {
    "harga.md": "harga",
    "layanan.md": "layanan",
    "gaya-rambut.md": "gaya-rambut",
    "tips-perawatan.md": "tips-perawatan",
    "booking-info.md": "booking-info",
}

_FRONT_MATTER_RE = re.compile(r"^---\s*\n(.*?)\n---\s*\n(.*)$", re.DOTALL)
_INDEX_CACHE: dict[str, tuple[int, int, list[dict[str, Any]]]] = {}


def parse_front_matter(content: str) -> tuple[dict[str, str], str]:
    """Parse optional YAML front-matter and return `(metadata, markdown_body)`."""
    normalized = content.replace("\r\n", "\n")
    match = _FRONT_MATTER_RE.match(normalized)
    if not match:
        return {}, normalized

    meta_block, body = match.groups()
    meta: dict[str, str] = {}
    for line in meta_block.strip().split("\n"):
        if ":" not in line:
            continue
        key, val = line.split(":", 1)
        clean_key = key.strip()
        if clean_key:
            meta[clean_key] = val.strip().strip("'\"")
    return meta, body


def _invalidate_cache(index_path: Path | None = None) -> None:
    if index_path is None:
        _INDEX_CACHE.clear()
        return
    _INDEX_CACHE.pop(str(index_path), None)


def _valid_http_url(value: str | None) -> str | None:
    if not value:
        return None
    cleaned = value.strip()
    if cleaned.startswith(("https://", "http://")):
        return cleaned
    return None


def _is_valid_indexed_doc(item: object) -> bool:
    if not isinstance(item, dict):
        return False
    if item.get("source_type") == "db":
        return False
    for field in ("id", "text", "file", "section"):
        val = item.get(field)
        if not isinstance(val, str) or not val.strip():
            return False
    return True


def build_knowledge_docs(
    kb_dir: Path,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Chunk all markdown files under `kb_dir` into BM25 documents and summaries."""
    root = Path(kb_dir)
    if not root.is_dir():
        return [], []

    docs: list[dict[str, Any]] = []
    summaries: list[dict[str, Any]] = []
    chunk_options = {
        "maxTokens": settings.rag_max_chunk_tokens,
        "minTokens": settings.rag_min_chunk_tokens,
        "overlapTokens": settings.rag_chunk_overlap,
        "mergeSections": settings.rag_merge_sections,
    }

    for path in sorted(root.glob("*.md")):
        if not path.is_file():
            continue
        content = path.read_text(encoding="utf-8")
        meta, body = parse_front_matter(content)
        topic = meta.get("topic", "").strip() or LEGACY_TOPIC_MAP.get(
            path.name, "tips-perawatan"
        )
        source_url = _valid_http_url(meta.get("source"))
        title = meta.get("title", "").strip()
        chunks = chunk_markdown(body, chunk_options)

        if not chunks:
            summaries.append({"file": path.name, "topic": topic, "inserted": 0})
            continue

        sha16 = hashlib.sha256(content.encode("utf-8")).hexdigest()[:16]
        is_crawled = meta.get("type", "").strip() == "crawled" or source_url is not None
        source_type = "crawled_web" if is_crawled else "admin_knowledge"
        review_status = "external_unreviewed" if is_crawled else "admin_authored"

        file_docs: list[dict[str, Any]] = []
        for idx, chunk in enumerate(chunks):
            text = chunk.text.strip()
            if not text:
                continue
            section = chunk.section.strip()
            if not section or (section == "Dokumen" and title):
                section = title or path.stem

            doc: dict[str, Any] = {
                "id": f"kb:{path.name}:{sha16}:{idx}",
                "section": section,
                "text": text,
                "file": path.name,
                "topic": topic,
                "source_type": source_type,
                "review_status": review_status,
            }
            if source_url is not None:
                doc["source_url"] = source_url
            if title:
                doc["title"] = title
            file_docs.append(doc)

        docs.extend(file_docs)
        summaries.append(
            {"file": path.name, "topic": topic, "inserted": len(file_docs)}
        )

    return docs, summaries


def reindex_bm25_knowledge(kb_dir: Path) -> list[dict[str, Any]]:
    """Rebuild `.bm25-index.json` atomically from `*.md` files in `kb_dir`."""
    root = Path(kb_dir)
    root.mkdir(parents=True, exist_ok=True)
    docs, summaries = build_knowledge_docs(root)
    index_path = root / INDEX_FILENAME
    payload = json.dumps(docs, ensure_ascii=False, indent=2)

    fd, tmp_name = tempfile.mkstemp(prefix=".bm25-index-", suffix=".tmp", dir=str(root))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
        os.replace(tmp_path, index_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)

    _invalidate_cache(index_path)
    return summaries


def load_bm25_knowledge_docs(kb_dir: Path) -> list[dict[str, Any]]:
    """Load validated BM25 knowledge documents from `.bm25-index.json` if present."""
    index_path = Path(kb_dir) / INDEX_FILENAME
    try:
        if not index_path.is_file():
            return []
        stat = index_path.stat()
        cache_key = str(index_path)
        cached = _INDEX_CACHE.get(cache_key)
        if cached and cached[0] == stat.st_mtime_ns and cached[1] == stat.st_size:
            return list(cached[2])

        raw = json.loads(index_path.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            raise ValueError("BM25 knowledge index must be a JSON array")

        docs = [dict(item) for item in raw if _is_valid_indexed_doc(item)]
        _INDEX_CACHE[cache_key] = (stat.st_mtime_ns, stat.st_size, docs)
        return list(docs)
    except (OSError, ValueError, TypeError) as exc:
        logger.warning(
            "BM25 knowledge index unreadable (%s); skipping", type(exc).__name__
        )
        return []
