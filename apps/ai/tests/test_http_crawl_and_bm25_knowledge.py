"""Tests for lightweight HTTP crawling, SSRF guards, and BM25 knowledge indexing."""

from __future__ import annotations

import json
import socket
from pathlib import Path
from unittest.mock import AsyncMock

import httpx
import pytest

from app.config import settings
from app.crawler.http_crawl import crawl_urls, make_crawled_filename, validate_crawl_url
from app.rag import live_services, rag_service
from app.rag.bm25_knowledge import (
    INDEX_FILENAME,
    load_bm25_knowledge_docs,
    reindex_bm25_knowledge,
)
from app.rag_app import app
from app.routers import knowledge


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "bad_url",
    [
        "http://127.0.0.1:8080/secret",
        "http://localhost:3000/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/internal",
        "https://100.67.221.11:5001/stacks",
        "ftp://example.com/file.html",
        "https://user:pass@example.com/tips",
    ],
)
async def test_validate_crawl_url_rejects_ssrf_and_invalid_schemes(
    bad_url: str,
) -> None:
    with pytest.raises(ValueError):
        await validate_crawl_url(bad_url, resolve_dns=False)


@pytest.mark.asyncio
async def test_validate_crawl_url_rejects_dns_resolving_to_cgnat(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fake_getaddrinfo(*args, **kwargs):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("100.67.221.11", 443))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    with pytest.raises(ValueError, match="diblokir"):
        await validate_crawl_url(
            "https://internal-alias.example/tips", resolve_dns=True
        )


@pytest.mark.asyncio
async def test_crawl_urls_blocks_redirect_to_loopback(tmp_path: Path) -> None:
    requested: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(str(request.url))
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        if request.url.path == "/start":
            return httpx.Response(302, headers={"Location": "http://127.0.0.1/admin"})
        return httpx.Response(200, text="should never reach")

    report = await crawl_urls(
        ["https://care.example/start"],
        output_dir=tmp_path,
        delay_seconds=0.0,
        transport=httpx.MockTransport(handler),
        resolve_dns=False,
    )

    assert report["crawled"] == []
    assert len(report["skipped"]) == 1
    assert all("127.0.0.1" not in url for url in requested)


@pytest.mark.asyncio
async def test_crawl_urls_respects_robots_disallow(tmp_path: Path) -> None:
    requested: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requested.append(str(request.url))
        if request.url.path == "/robots.txt":
            return httpx.Response(
                200,
                headers={"content-type": "text/plain"},
                text="User-agent: *\nDisallow: /tips/\n",
            )
        return httpx.Response(
            200, headers={"content-type": "text/html"}, text="<html></html>"
        )

    report = await crawl_urls(
        ["https://care.example/tips/ketombe"],
        output_dir=tmp_path,
        delay_seconds=0.0,
        transport=httpx.MockTransport(handler),
        resolve_dns=False,
    )

    assert report["crawled"] == []
    assert report["skipped"] == [
        {"url": "https://care.example/tips/ketombe", "reason": "robots_disallow"}
    ]
    assert requested == ["https://care.example/robots.txt"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "status,html,expected_reason",
    [
        (
            200,
            "<html><body><main>Just a moment... Please verify you are human to continue reading this article on our website.</main></body></html>",
            "antibot_challenge",
        ),
        (403, "Forbidden", "http_403"),
    ],
)
async def test_crawl_urls_skips_antibot_and_403_without_bypass(
    tmp_path: Path, status: int, html: str, expected_reason: str
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/robots.txt":
            return httpx.Response(404)
        return httpx.Response(
            status,
            headers={"content-type": "text/html; charset=utf-8"},
            text=html,
        )

    report = await crawl_urls(
        ["https://care.example/tips/guarded"],
        output_dir=tmp_path,
        delay_seconds=0.0,
        transport=httpx.MockTransport(handler),
        resolve_dns=False,
    )

    assert report["crawled"] == []
    assert report["skipped"] == [
        {"url": "https://care.example/tips/guarded", "reason": expected_reason}
    ]
    assert list(tmp_path.glob("*.md")) == []


@pytest.mark.asyncio
async def test_crawl_urls_saves_markdown_builds_bm25_index_and_serves_rag_citation(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    requested_paths: list[str] = []

    index_html = (
        "<html><head><title>Indeks Tips Perawatan</title></head><body>"
        "<main><h2>Panduan Utama Rambut</h2>"
        "<p>Kumpulan panduan perawatan rambut harian di rumah dengan bahan yang aman dan lembut untuk kulit kepala sensitif maupun berminyak.</p>"
        '<a href="/tips/ketombe">Ketombe</a>'
        '<a href="/tips/rontok">Rontok</a>'
        '<a href="/other-section">Outside Prefix</a>'
        '<a href="/tips/brochure.pdf">PDF</a>'
        "</main></body></html>"
    )
    ketombe_html = (
        "<html><head><title>Tips Ketombe Membandel</title></head><body>"
        "<article><h2>Mengatasi Ketombe Kulit Kepala</h2>"
        "<p>Gunakan sampo anti-ketombe lembut zink pyrithione dua kali seminggu dan bilas hingga bersih agar kulit kepala bebas ketombe dan tidak gatal.</p>"
        "</article></body></html>"
    )
    rontok_html = (
        "<html><head><title>Tips Rambut Rontok</title></head><body>"
        "<article><h2>Mengurangi Kerontokan Rambut</h2>"
        "<p>Hindari mengikat rambut terlalu kencang dan sisir perlahan dengan sisir bergigi jarang saat setengah kering.</p>"
        "</article></body></html>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        requested_paths.append(request.url.path)
        if request.url.path == "/robots.txt":
            return httpx.Response(
                200,
                headers={"content-type": "text/plain"},
                text="User-agent: *\nAllow: /tips/\n",
            )
        pages = {
            "/tips/": index_html,
            "/tips/ketombe": ketombe_html,
            "/tips/rontok": rontok_html,
        }
        body = pages.get(request.url.path)
        if body is None:
            return httpx.Response(404)
        return httpx.Response(
            200,
            headers={"content-type": "text/html; charset=utf-8"},
            text=body,
        )

    kb_dir = tmp_path / "knowledge"
    report = await crawl_urls(
        ["https://care.example/tips/"],
        output_dir=kb_dir,
        max_pages_per_target=2,
        delay_seconds=0.0,
        transport=httpx.MockTransport(handler),
        resolve_dns=False,
    )

    assert len(report["crawled"]) == 2
    assert "/other-section" not in requested_paths
    assert "/tips/brochure.pdf" not in requested_paths
    assert "/tips/rontok" not in requested_paths

    ketombe_file = kb_dir / make_crawled_filename("https://care.example/tips/ketombe")
    assert ketombe_file.is_file()
    raw_md = ketombe_file.read_text(encoding="utf-8")
    assert "topic: tips-perawatan" in raw_md
    assert "source: https://care.example/tips/ketombe" in raw_md
    assert "type: crawled" in raw_md

    summaries = reindex_bm25_knowledge(kb_dir)
    assert len(summaries) == 2
    assert (kb_dir / INDEX_FILENAME).is_file()

    # Load minimal frozen corpus alongside indexed knowledge docs without network calls
    corpus_file = tmp_path / "corpus.json"
    corpus_file.write_text(
        json.dumps(
            [
                {
                    "id": "care:baseline:1",
                    "section": "Perawatan Dasar",
                    "text": "Keramas secukupnya sesuai kebutuhan kulit kepala.",
                    "source_type": "official_professional_guidance",
                    "topic": "tips-perawatan",
                    "file": "education/base.md",
                }
            ]
        ),
        encoding="utf-8",
    )
    monkeypatch.setattr(
        rag_service.settings, "rag_retrieval_provider", "bm25_source_balanced"
    )
    monkeypatch.setattr(rag_service.settings, "rag_context_selection", "source_scoped")
    monkeypatch.setattr(rag_service.settings, "rag_corpus_file", corpus_file)
    monkeypatch.setattr(rag_service.settings, "rag_runtime_corpus_file", None)
    monkeypatch.setattr(rag_service.settings, "rag_knowledge_dir", kb_dir)
    monkeypatch.setattr(rag_service.settings, "ai_llm_provider", "local")
    monkeypatch.setattr(live_services, "load_services", AsyncMock(return_value=[]))

    result = await rag_service.RagService().answer(
        "Bagaimana tips mengatasi ketombe dengan zink pyrithione?",
        live_services=True,
        allow_web=False,
    )
    assert "ketombe" in result["reply"].casefold()
    assert any(
        s.get("url") == "https://care.example/tips/ketombe" for s in result["sources"]
    )


@pytest.mark.asyncio
async def test_delete_knowledge_updates_bm25_index(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(settings, "rag_retrieval_provider", "bm25_source_balanced")
    monkeypatch.setattr(settings, "production", True)
    monkeypatch.setattr(settings, "agent_internal_token", "test-internal-secret")
    monkeypatch.setattr(knowledge, "KNOWLEDGE_DIR", tmp_path)

    (tmp_path / "crawled-keep.md").write_text(
        "---\ntopic: tips-perawatan\nsource: https://care.example/keep\n---\n\n"
        "## Rambut Sehat\nGunakan sisir bergigi jarang setelah keramas.\n",
        encoding="utf-8",
    )
    (tmp_path / "crawled-remove.md").write_text(
        "---\ntopic: tips-perawatan\nsource: https://care.example/remove\n---\n\n"
        "## Artikel Hapus\nKandungan unik penghapusketombexyz hanya ada di dokumen ini.\n",
        encoding="utf-8",
    )
    reindex_bm25_knowledge(tmp_path)
    assert any(
        "penghapusketombexyz" in d["text"] for d in load_bm25_knowledge_docs(tmp_path)
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        res = await client.delete(
            "/ai/knowledge/crawled-remove.md",
            headers={"X-Internal-Token": "test-internal-secret"},
        )

    assert res.status_code == 200
    assert not (tmp_path / "crawled-remove.md").exists()
    remaining_docs = load_bm25_knowledge_docs(tmp_path)
    assert remaining_docs
    assert all(d["file"] != "crawled-remove.md" for d in remaining_docs)
    assert all("penghapusketombexyz" not in d["text"] for d in remaining_docs)
