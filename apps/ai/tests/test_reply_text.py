"""Customers never see document file names, internal terms or formal address."""

import re
from unittest.mock import AsyncMock

import pytest
from app.rag.prompt_builder import build_prompt
from app.rag.reply_text import normalize_reply, public_sources
from app.rag.retriever import RetrievedDoc


@pytest.mark.parametrize(
    "raw,shown",
    [
        (
            "Menurut aftercare/keratin-duration.md, hasilnya tahan 6 bulan [1].",
            "Menurut panduan perawatan, hasilnya tahan 6 bulan [1].",
        ),
        ("Tahan 6 bulan (Sumber: keratin.md).", "Tahan 6 bulan."),
        ("Tahan 6 bulan [care.md#Lama hasil] [2].", "Tahan 6 bulan [2]."),
        ("Lihat dokumen `harga.md` dulu.", "Lihat panduan perawatan dulu."),
        ("care.md#Lama hasil: 6 bulan.", "Lama hasil: 6 bulan."),
        ("Tunggu 3 hari.\nSumber: education/heat-care.md", "Tunggu 3 hari."),
        ("Anda bisa datang. Rambut Anda aman.", "Kamu bisa datang. Rambut kamu aman."),
        (
            "Tahan 3–6 bulan — tergantung rambut.",
            "Tahan 3 sampai 6 bulan, tergantung rambut.",
        ),
        (
            "- **Keratin**: Rp250.000. [1]\n\n\n\nOke .",
            "- **Keratin**: Rp250.000. [1]\n\nOke.",
        ),
    ],
)
def test_reply_is_cleaned(raw, shown):
    assert normalize_reply(raw) == shown


@pytest.mark.parametrize(
    "reply",
    [
        "Harga **Keratin Smooth Treatment**: **Rp250.000**. [1]",
        "Kunjungi https://tiensalon.my.id/services atau tiensalon.my.id.",
        "• Tunggu 3 hari.\n• Pakai kondisioner [2].",
    ],
)
def test_clean_reply_is_unchanged(reply):
    assert normalize_reply(reply) == reply


def test_sources_keep_links_and_lose_the_extension():
    sources = [
        {
            "file": "aftercare/x.md",
            "title": "Lama hasil keratin",
            "url": "https://a.id",
        },
        {"file": "web:artikel", "title": "Artikel"},
    ]

    shown = public_sources(sources)

    assert [s["file"] for s in shown] == ["aftercare/x", "web:artikel"]
    assert shown[0]["url"] == "https://a.id"
    assert sources[0]["file"] == "aftercare/x.md"


def test_model_never_reads_document_file_names():
    doc = RetrievedDoc(
        id="1", file="aftercare/x.md", section="Lama hasil keratin", snippet="6 bulan"
    )

    prompt = build_prompt("Keratin tahan berapa lama?", [doc])[1]["content"]

    assert "[1] Lama hasil keratin\n6 bulan" in prompt
    assert ".md" not in prompt


def test_model_is_told_to_stay_on_the_question_and_the_evidence():
    system, user = (
        m["content"] for m in build_prompt("Keratin tahan berapa lama?", [])
    )

    assert "HANYA yang ditanyakan" in system and "hanya yang ditanyakan" in user
    assert "penjelasan yang tidak tertulis di dokumen" in system
    assert "bukan hasil atau janji TIEN SALON" in system


@pytest.mark.asyncio
async def test_chat_route_returns_the_cleaned_reply(monkeypatch):
    from app.routers import chat

    answer = AsyncMock(
        return_value={
            "reply": "Menurut care.md, Anda tunggu 3 hari [1].",
            "sources": [{"file": "care.md", "title": "Panduan", "citation_number": 1}],
            "contextId": "ctx-1",
        }
    )
    monkeypatch.setattr(chat.rag_service, "answer", answer)

    data = (await chat.chat(chat.ChatRequest(message="Kapan keramas?")))["data"]

    assert data["reply"] == "Menurut panduan perawatan, kamu tunggu 3 hari [1]."
    assert not re.search(r"\.md\b", str(data))


def test_offline_reply_reads_a_service_as_a_sentence():
    from app.rag.rag_service import RagService

    doc = RetrievedDoc(
        file="services.live.json",
        section="Keratin Smooth Treatment",
        snippet="Layanan aktif: Keratin Smooth Treatment\nHarga reguler: Rp250.000\n"
        "Durasi: 150 menit\nDeskripsi: Rambut lebih halus.\n"
        "Sumber: database aktif melalui API, dibaca 2026-12-25T00:00:00+00:00.",
    )

    reply = RagService._fallback_reply("harga keratin", [doc])

    assert (
        "- Keratin Smooth Treatment: Rp250.000, 150 menit. Rambut lebih halus." in reply
    )
    assert "database" not in reply and "API" not in reply
