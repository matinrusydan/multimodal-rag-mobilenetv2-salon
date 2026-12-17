"""Unit tests for direct read-only PostgreSQL reader and caller fallbacks."""

from __future__ import annotations

from datetime import date
from unittest.mock import AsyncMock

import pytest
from app import db_reader, settings_loader
from app.rag import agent_tools, live_services


class FakeCursor:
    """Minimal in-memory DB cursor matching SQL fragments in sequence."""

    def __init__(self, handler):
        self._handler = handler
        self._rows: list[tuple] = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, sql: str, params=()):
        self._rows = list(self._handler(sql, params))

    def fetchall(self) -> list[tuple]:
        return list(self._rows)

    def fetchone(self) -> tuple | None:
        return self._rows[0] if self._rows else None


class FakeConnection:
    """Minimal context-managed connection wrapping FakeCursor."""

    def __init__(self, handler):
        self._handler = handler

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def cursor(self) -> FakeCursor:
        return FakeCursor(self._handler)


def _enable_direct_db(monkeypatch, handler) -> list[tuple[str, tuple]]:
    queries: list[tuple[str, tuple]] = []

    def tracked(sql: str, params=()):
        queries.append((sql, tuple(params) if params else ()))
        return handler(sql, params)

    monkeypatch.setenv("ALLOW_DIRECT_DB_IN_TESTS", "1")
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@db.example.test/neondb")
    monkeypatch.delenv("API_BASE_URL", raising=False)
    monkeypatch.delenv("AI_DATA_SOURCE", raising=False)
    monkeypatch.setattr(db_reader, "_connect", lambda: FakeConnection(tracked))
    return queries


def test_should_use_direct_db_rules(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@db.example.test/neondb")
    monkeypatch.delenv("API_BASE_URL", raising=False)
    monkeypatch.delenv("AI_DATA_SOURCE", raising=False)
    monkeypatch.delenv("ALLOW_DIRECT_DB_IN_TESTS", raising=False)

    # Pytest suppresses direct DB reads unless explicitly opted in.
    assert db_reader.should_use_direct_db() is False

    # Vercel production shape: PYTEST_CURRENT_TEST absent, DATABASE_URL set, API_BASE_URL unset.
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    assert db_reader.should_use_direct_db() is True

    # Local / Express-bound shape: API_BASE_URL present -> uses Express API.
    monkeypatch.setenv("API_BASE_URL", "http://127.0.0.1:4000")
    assert db_reader.should_use_direct_db() is False

    # Explicit overrides take precedence.
    monkeypatch.setenv("AI_DATA_SOURCE", "db")
    assert db_reader.should_use_direct_db() is True

    monkeypatch.delenv("API_BASE_URL", raising=False)
    monkeypatch.setenv("AI_DATA_SOURCE", "api")
    assert db_reader.should_use_direct_db() is False

    monkeypatch.setenv("AI_DATA_SOURCE", "db")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setattr(db_reader.settings, "database_url", None)
    assert db_reader.should_use_direct_db() is False


@pytest.mark.asyncio
async def test_live_services_loads_from_direct_db_without_http(monkeypatch) -> None:
    queries = _enable_direct_db(
        monkeypatch,
        lambda sql, params: [
            (
                1,
                "Signature Hair Spa",
                "signature-hair-spa",
                285000,
                90,
                "Perawatan spa rambut premium.",
                "Hair Treatment",
                True,
            ),
            (
                2,
                "Creambath Tradisional",
                "creambath-tradisional",
                150000,
                60,
                None,
                None,
                True,
            ),
        ],
    )
    monkeypatch.setattr(
        live_services,
        "_read_payload",
        AsyncMock(side_effect=AssertionError("HTTP API must not be called")),
    )

    docs = await live_services.load_services()

    assert len(docs) == 2
    assert docs[0]["id"] == "live:services:1"
    assert docs[0]["fields"]["price"] == 285000
    assert docs[0]["fields"]["duration_min"] == 90
    assert docs[1]["fields"]["description"] == ""
    assert docs[1]["fields"]["category"] == ""
    assert "WHERE is_active = TRUE" in queries[0][0]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "bad_row",
    [
        {
            "id": 9,
            "name": "Bad Price",
            "slug": "bad-price",
            "price": -5000,
            "durationMin": 30,
            "description": "",
            "category": "",
            "isActive": True,
        },
        {
            "id": 10,
            "name": "Bool Duration",
            "slug": "bool-duration",
            "price": 50000,
            "durationMin": True,
            "description": "",
            "category": "",
            "isActive": True,
        },
    ],
)
async def test_live_services_validates_direct_db_rows(monkeypatch, bad_row) -> None:
    _enable_direct_db(monkeypatch, lambda sql, params: [])
    monkeypatch.setattr(db_reader, "list_active_services", lambda: [bad_row])

    with pytest.raises(ValueError, match="Invalid service number"):
        await live_services.load_services()


@pytest.mark.asyncio
async def test_live_services_ignores_inactive_rows_in_direct_db(monkeypatch) -> None:
    _enable_direct_db(monkeypatch, lambda sql, params: [])
    monkeypatch.setattr(
        db_reader,
        "list_active_services",
        lambda: [
            {
                "id": 3,
                "name": "Arsip Layanan",
                "slug": "arsip-layanan",
                "price": 100000,
                "durationMin": 45,
                "description": "",
                "category": "",
                "isActive": False,
            }
        ],
    )

    docs = await live_services.load_services()
    assert docs == []


def test_settings_loader_reads_jsonb_and_string_settings_with_invalidate(
    monkeypatch,
) -> None:
    state: dict[str, object] = {
        "openai_compatible": {
            "baseUrl": "https://xrouter.example.test/v1/",
            "apiKey": "sk-db-initial",
            "modelPrefix": "/xr/",
            "model": "gpt-4o-mini",
        },
        "gemini_api_key": "AIza-db-initial",
    }

    def handler(sql: str, params):
        key = params[0] if params else None
        val = state.get(key)
        return [(val,)] if val is not None else []

    _enable_direct_db(monkeypatch, handler)
    monkeypatch.setenv("ALLOW_SETTINGS_LOADER_IN_TESTS", "1")
    monkeypatch.setattr(settings_loader.settings, "agent_internal_token", None)
    settings_loader.invalidate()

    try:
        cfg = settings_loader.openai_compatible_config()
        assert cfg == {
            "base_url": "https://xrouter.example.test/v1",
            "api_key": "sk-db-initial",
            "model_prefix": "xr",
            "model": "gpt-4o-mini",
        }
        assert settings_loader.gemini_api_key() == "AIza-db-initial"

        # Update DB state with stringified JSON and invalidation clears TTL cache.
        state["openai_compatible"] = (
            '{"baseUrl":"https://9router.example.test/v1","apiKey":"sk-db-2","modelPrefix":"9r","model":"claude-sonnet-4"}'
        )
        state["gemini_api_key"] = "AIza-db-updated"
        settings_loader.invalidate()

        updated_cfg = settings_loader.openai_compatible_config()
        assert updated_cfg is not None
        assert updated_cfg["base_url"] == "https://9router.example.test/v1"
        assert updated_cfg["api_key"] == "sk-db-2"
        assert updated_cfg["model_prefix"] == "9r"
        assert settings_loader.gemini_api_key() == "AIza-db-updated"
    finally:
        settings_loader.invalidate()


@pytest.mark.asyncio
async def test_agent_tools_use_direct_db_for_all_summary_tools(monkeypatch) -> None:
    def handler(sql: str, params):
        if "FROM services" in sql and "COUNT(*)" in sql and "GROUP BY" not in sql:
            return [(8, 6, 120000, 450000)]
        if "FROM services" in sql and "GROUP BY category" in sql:
            return [("Treatment", 4, 150000, 350000, 72.5)]
        if "FROM services WHERE is_active = TRUE ORDER BY id ASC" in sql:
            return [
                (1, "Hair Spa", "hair-spa", 285000, 90, "Spa rambut", "Treatment", True)
            ]
        if "FROM payments WHERE" in sql and "GROUP BY method" in sql:
            return [("qris", 3, 750000), ("cash", 1, 150000)]
        if "status <> 'paid'" in sql:
            return [(2,)]
        if "FROM payments WHERE" in sql:
            return [(4, 900000)]
        if "FROM reservations GROUP BY status" in sql:
            return [("confirmed", 5), ("pending", 2)]
        if "FROM reservations WHERE date >=" in sql:
            return [(date(2026, 12, 17), 3, 600000)]
        if "FROM reservations" in sql:
            return [(7,)]
        raise AssertionError(f"Unexpected SQL: {sql}")

    queries = _enable_direct_db(monkeypatch, handler)
    monkeypatch.setattr(
        agent_tools,
        "api_get",
        AsyncMock(side_effect=AssertionError("HTTP API must not be called")),
    )

    svc_res = await agent_tools.execute_tool("get_services_summary", {})
    assert svc_res["ok"] is True
    assert svc_res["result"]["stats"] == {
        "total": 8,
        "active": 6,
        "minPrice": 120000,
        "maxPrice": 450000,
    }
    assert svc_res["result"]["byCategory"] == [
        {
            "category": "Treatment",
            "count": 4,
            "minPrice": 150000,
            "maxPrice": 350000,
            "avgDurationMin": 73,
        }
    ]
    assert len(svc_res["result"]["services"]) == 1

    rev_all = await agent_tools.execute_tool("get_revenue_summary", {})
    assert rev_all == {
        "ok": True,
        "result": {
            "total_paid": 900000,
            "count_paid": 4,
            "pending_count": 2,
            "by_method": [
                {"method": "qris", "total": 750000, "count": 3},
                {"method": "cash", "total": 150000, "count": 1},
            ],
        },
    }

    before_len = len(queries)
    rev_filtered = await agent_tools.execute_tool(
        "get_revenue_summary", {"from": "2026-12-01", "to": "2026-12-31"}
    )
    assert rev_filtered["ok"] is True
    filtered_queries = queries[before_len:]
    assert any(
        "paid_at >= %s" in sql
        and "paid_at <= %s" in sql
        and params == ("2026-12-01 00:00:00", "2026-12-31 23:59:59")
        for sql, params in filtered_queries
    )

    bad_date = await agent_tools.execute_tool(
        "get_revenue_summary", {"from": "2026-02-31"}
    )
    assert bad_date["ok"] is False
    assert "YYYY-MM-DD" in bad_date["error"]

    res_stats = await agent_tools.execute_tool("get_reservations_stats", {"days": 14})
    assert res_stats == {
        "ok": True,
        "result": {
            "total": 7,
            "by_status": [
                {"status": "confirmed", "count": 5},
                {"status": "pending", "count": 2},
            ],
            "by_day": [
                {"date": "2026-12-17", "count": 3, "total": 600000},
            ],
        },
    }
