"""Customer-facing replies address the visitor as "kamu", like the rest of the site."""

import json
import re
from pathlib import Path

from app.rag.answer_policy import service_clarification
from app.rag.care_intent import conditioner_clarification, unresolved_reference
from app.rag.catalog_operations import catalog_answer
from app.rag.prompt_builder import build_prompt

CORPUS = (
    Path(__file__).resolve().parents[1] / "rag/eval/curated-development-v2/corpus.json"
)
FORMAL = re.compile(r"\bAnda\b")


def test_system_prompt_asks_for_kamu() -> None:
    system = build_prompt("Cara merawat rambut kering?", [])[0]["content"]

    assert "Sapa pelanggan dengan 'kamu'" in system
    assert not FORMAL.search(system.replace("jangan 'Anda'", ""))


def test_fixed_clarifications_use_kamu() -> None:
    corpus = json.loads(CORPUS.read_text(encoding="utf-8"))
    replies = [
        conditioner_clarification("Cara memakai conditioner?")["reply"],
        unresolved_reference("Bagaimana cara pakai produk ini?")["reply"],
        unresolved_reference("Berapa lama treatment itu bertahan?")["reply"],
        service_clarification("Berapa biaya treatment itu?", CORPUS)["reply"],
        catalog_answer("Layanan tidak di bawah Rp300.000", corpus)["reply"],
    ]

    for reply in replies:
        assert not FORMAL.search(reply), reply
        assert re.search(r"\b[Kk]amu\b", reply), reply
