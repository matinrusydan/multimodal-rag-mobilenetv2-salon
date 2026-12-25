"""The v2 bundle keeps every v1 document and answers aftercare questions from sources."""

import json
from unittest.mock import AsyncMock

import pytest
from app.config import BASE_DIR
from app.rag import chatgpt_plan, live_services, rag_service
from app.rag.corpus_loader import load_corpus
from app.rag.extend_runtime_corpus import extend

RUNTIME = BASE_DIR / "rag/runtime"
ADDITIONS = BASE_DIR / "rag/sources/aftercare-2026-12-25.json"


def bundle(version: str) -> list[dict]:
    return load_corpus(RUNTIME / version / "corpus.json", require_manifest=True)


def test_v2_is_v1_plus_the_reviewed_additions(tmp_path):
    extend(RUNTIME / "curated-care-v1", ADDITIONS, tmp_path / "curated-care-v2")

    for name in ("corpus.json", "source-register.json", "manifest.json"):
        built = (tmp_path / "curated-care-v2" / name).read_bytes()
        assert built == (RUNTIME / "curated-care-v2" / name).read_bytes(), name
    previous = bundle("curated-care-v1")
    assert bundle("curated-care-v2")[: len(previous)] == previous


def test_existing_bundle_is_never_overwritten():
    with pytest.raises(ValueError, match="new version directory"):
        extend(RUNTIME / "curated-care-v1", ADDITIONS, RUNTIME / "curated-care-v2")


def test_every_wash_wait_document_states_the_salon_rule():
    documents = [d for d in bundle("curated-care-v2") if "wash-wait" in d["id"]]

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
        RUNTIME / "curated-care-v2/corpus.json",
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
