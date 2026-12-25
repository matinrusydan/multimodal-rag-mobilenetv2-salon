"""Customers ask with everyday words, not with the English names in the catalog."""

import pytest
from app.rag.answer_policy import service_clarification
from app.rag.catalog_operations import catalog_answer
from app.rag.rag_service import _with_named_services
from app.rag.service_matching import match_services

SERVICES = [
    ("Precision Haircut", "Haircut", 40000),
    ("Keratin Smooth Treatment", "Smoothing", 250000),
    ("Color Gloss Refresh", "Hair Coloring", 150000),
    ("Volume Blowout Styling", "Hair Styling", 25000),
    ("Soft Wave Perming", "Perming", 80000),
]


def record(number, name, category, price, mode="live"):
    return {
        "id": f"{mode}:services:{number}",
        "source_type": "db",
        "file": "services.live.json",
        "section": name,
        "business_mode": mode,
        "text": f"Layanan aktif: {name}",
        "fields": {
            "id": number,
            "name": name,
            "category": category,
            "price": price,
            "duration_min": 60,
        },
    }


@pytest.fixture
def catalog():
    return [record(i, *service) for i, service in enumerate(SERVICES, 1)]


@pytest.mark.parametrize(
    "query,name,price",
    [
        ("Berapa harga potong rambut?", "Precision Haircut", "Rp40.000"),
        ("Harga cat rambut berapa?", "Color Gloss Refresh", "Rp150.000"),
        ("Berapa biaya warnain rambut?", "Color Gloss Refresh", "Rp150.000"),
        ("Harga keriting rambut berapa?", "Soft Wave Perming", "Rp80.000"),
        ("Berapa harga blow?", "Volume Blowout Styling", "Rp25.000"),
    ],
)
def test_everyday_word_gives_the_price_directly(catalog, query, name, price):
    answer = catalog_answer(query, catalog, mode="live")

    assert answer["status"] == "catalog_lookup"
    assert name in answer["reply"] and price in answer["reply"]
    assert len(answer["sources"]) == 1


@pytest.mark.parametrize(
    "query",
    [
        # The salon has not listed a smoothing price separately from keratin.
        "Berapa harga smoothing?",
        # Here "keriting" is the hair type, not the service.
        "Harga smoothing buat rambut keriting?",
        "Ada potong harga?",
    ],
)
def test_unclear_word_never_picks_a_service(catalog, query):
    assert match_services(query, catalog) == []


def test_everyday_word_needs_exactly_one_live_service(catalog):
    second = record(9, "Kids Haircut Deluxe", "Haircut", 30000)
    snapshot = [record(1, "Precision Haircut", "Haircut", 40000, mode="snapshot")]

    assert match_services("Berapa harga potong rambut?", [*catalog, second]) == []
    assert match_services("Berapa harga potong rambut?", snapshot) == []


@pytest.mark.parametrize(
    "query", ["Berapa harga bleaching?", "Harga rambut panjang beda nggak?"]
)
def test_salon_documents_answer_before_the_service_list(catalog, query):
    assert service_clarification(query, None, corpus=catalog, live=True) is None


def test_named_service_joins_the_evidence_once(catalog):
    query = "Berapa harga potong rambut pendek?"

    docs = _with_named_services(query, catalog, [])

    assert [d.section for d in docs] == ["Precision Haircut"]
    assert _with_named_services(query, catalog, docs) == docs
