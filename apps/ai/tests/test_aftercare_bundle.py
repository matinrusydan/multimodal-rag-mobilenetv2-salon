"""Newer bundles keep every earlier document and answer customers from sources."""

import json
from unittest.mock import AsyncMock

import pytest
from app.config import BASE_DIR
from app.rag import chatgpt_plan, live_services, rag_service
from app.rag.corpus_loader import load_corpus
from app.rag.extend_runtime_corpus import extend

RUNTIME = BASE_DIR / "rag/runtime"
ADDITIONS = BASE_DIR / "rag/sources/aftercare-2026-12-25.json"
SALON_ANSWERS = BASE_DIR / "rag/sources/salon-answers-2026-12-26.json"


def bundle(version: str) -> list[dict]:
    return load_corpus(RUNTIME / version / "corpus.json", require_manifest=True)


@pytest.mark.parametrize(
    "base,additions,new",
    [
        ("curated-care-v1", ADDITIONS, "curated-care-v2"),
        ("curated-care-v2", SALON_ANSWERS, "curated-care-v3"),
    ],
)
def test_new_bundle_is_the_base_plus_reviewed_additions(tmp_path, base, additions, new):
    extend(RUNTIME / base, additions, tmp_path / new)

    for name in ("corpus.json", "source-register.json", "manifest.json"):
        built = (tmp_path / new / name).read_bytes()
        assert built == (RUNTIME / new / name).read_bytes(), name
    previous = bundle(base)
    assert bundle(new)[: len(previous)] == previous


def test_existing_bundle_is_never_overwritten():
    with pytest.raises(ValueError, match="new version directory"):
        extend(RUNTIME / "curated-care-v1", ADDITIONS, RUNTIME / "curated-care-v2")


def test_every_wash_wait_document_states_the_salon_rule():
    documents = [d for d in bundle("curated-care-v3") if "wash-wait" in d["id"]]

    assert len(documents) == 3
    assert all("TIEN SALON" in d["text"] and "3 hari" in d["text"] for d in documents)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "query,evidence,fact",
    [
        ("Keratin tahan berapa lama?", "care:S11:keratin-duration:v1", "6 bulan"),
        (
            "Keriting di salon tahan berapa lama?",
            "care:S14:perm-duration:v1",
            "3 sampai 6 bulan",
        ),
        ("Warna rambut tahan berapa lama?", "care:S15:color-fading:v1", "6 minggu"),
        (
            "Habis perming kapan boleh keramas?",
            "care:S14:perm-first-48-hours:v1",
            "48 jam",
        ),
        (
            "Berapa harga keratin dan kapan boleh keramas?",
            "care:S10:keratin-wash-wait:v1",
            "3 hari",
        ),
        (
            "Potong rambut udah termasuk keramas?",
            "salon:T02:haircut-includes:v1",
            "termasuk keramas",
        ),
        (
            "Harga rambut panjang beda nggak?",
            "salon:T02:same-price-hair-length:v1",
            "sama untuk rambut pendek",
        ),
        ("Berapa harga bleaching?", "salon:T02:bleaching-accepted:v1", "bleaching"),
        (
            "Rambut bekas bleaching bisa smoothing?",
            "salon:T02:straightening-after-bleach:v1",
            "harus treatment dulu",
        ),
    ],
)
async def test_aftercare_questions_reach_the_model_with_evidence(
    monkeypatch, query, evidence, fact
):
    settings = rag_service.settings
    monkeypatch.setattr(settings, "rag_retrieval_provider", "bm25_source_balanced")
    monkeypatch.setattr(settings, "rag_context_selection", "source_scoped")
    monkeypatch.setattr(settings, "ai_llm_provider", "chatgpt")
    monkeypatch.setattr(
        settings,
        "rag_runtime_corpus_file",
        RUNTIME / "curated-care-v3/corpus.json",
    )
    monkeypatch.setattr(settings, "rag_knowledge_dir", RUNTIME / "no-local-notes")
    services = [
        d for d in load_corpus(settings.rag_corpus_file) if d["source_type"] == "db"
    ]
    monkeypatch.setattr(
        live_services, "load_services", AsyncMock(return_value=services)
    )
    monkeypatch.setattr(chatgpt_plan, "available", lambda: True)
    model = AsyncMock(return_value="Jawaban [1].")
    monkeypatch.setattr(chatgpt_plan, "generate", model)

    result = await rag_service.RagService().answer(
        query, live_services=True, include_trace=True, allow_web=False
    )

    model.assert_awaited_once()
    documents = {d["id"]: d["snippet"] for d in result["_trace"]["retrieved_docs"]}
    assert fact in documents[evidence]
    assert fact in json.dumps(model.await_args.args, ensure_ascii=False, default=str)
