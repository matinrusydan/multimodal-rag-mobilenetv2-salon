"""Read-only PostgreSQL helpers when apps/ai cannot call back into Express API."""

from __future__ import annotations

import json
import os
import re
from datetime import UTC, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.config import settings

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _database_dsn() -> str:
    return (os.getenv("DATABASE_URL") or settings.database_url or "").strip()


def should_use_direct_db() -> bool:
    """Return True when apps/ai should read live business data directly from PostgreSQL."""
    if (
        os.getenv("PYTEST_CURRENT_TEST")
        and os.getenv("ALLOW_DIRECT_DB_IN_TESTS") != "1"
    ):
        return False

    dsn = _database_dsn()
    mode = os.getenv("AI_DATA_SOURCE", "").strip().lower()
    if mode == "api":
        return False
    if mode == "db":
        return bool(dsn)

    return bool(dsn) and not os.getenv("API_BASE_URL", "").strip()


def _connect() -> Any:
    dsn = _database_dsn()
    if not dsn:
        raise RuntimeError("DATABASE_URL belum dikonfigurasi")

    import psycopg

    return psycopg.connect(dsn, connect_timeout=5, autocommit=True)


def _round_half_up(value: Any) -> int:
    if value is None:
        return 0
    return int(Decimal(str(value)).to_integral_value(rounding=ROUND_HALF_UP))


def _validate_iso_date(value: str | None, field: str) -> str | None:
    if value is None:
        return None
    cleaned = str(value).strip()
    if not cleaned:
        return None
    if not _DATE_RE.fullmatch(cleaned):
        raise ValueError(f"Format tanggal {field} harus YYYY-MM-DD")
    try:
        datetime.strptime(cleaned, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"Format tanggal {field} harus YYYY-MM-DD") from exc
    return cleaned


def list_active_services() -> list[dict[str, Any]]:
    """Return active services using the exact public schema expected by live_services."""
    sql = (
        "SELECT id, name, slug, price, duration_min, description, category, is_active "
        "FROM services WHERE is_active = TRUE ORDER BY id ASC"
    )
    with _connect() as conn, conn.cursor() as cur:
        cur.execute(sql)
        rows = cur.fetchall()

    return [
        {
            "id": int(row[0]),
            "name": str(row[1]),
            "slug": str(row[2]),
            "price": int(row[3]),
            "durationMin": int(row[4]),
            "description": "" if row[5] is None else str(row[5]),
            "category": None if row[6] is None else str(row[6]),
            "isActive": bool(row[7]),
        }
        for row in rows
    ]


def get_setting(key: str) -> Any:
    """Read a site_settings entry by key, decoding stringified JSON objects/arrays."""
    sql = "SELECT value FROM site_settings WHERE key = %s LIMIT 1"
    with _connect() as conn, conn.cursor() as cur:
        cur.execute(sql, (key,))
        row = cur.fetchone()

    if not row:
        return None

    val = row[0]
    if isinstance(val, str):
        trimmed = val.strip()
        if trimmed.startswith(("{", "[")):
            try:
                return json.loads(trimmed)
            except ValueError:
                return val
    return val


def get_services_summary() -> dict[str, Any]:
    """Return aggregate stats, per-category breakdown, and active service list."""
    stats_sql = (
        "SELECT COUNT(*), "
        "COUNT(*) FILTER (WHERE is_active = TRUE), "
        "COALESCE(MIN(price) FILTER (WHERE is_active = TRUE), 0), "
        "COALESCE(MAX(price) FILTER (WHERE is_active = TRUE), 0) "
        "FROM services"
    )
    category_sql = (
        "SELECT category, COUNT(*), COALESCE(MIN(price), 0), "
        "COALESCE(MAX(price), 0), COALESCE(AVG(duration_min), 0) "
        "FROM services WHERE is_active = TRUE GROUP BY category"
    )
    services_sql = (
        "SELECT id, name, slug, price, duration_min, description, category, is_active "
        "FROM services WHERE is_active = TRUE ORDER BY id ASC"
    )
    with _connect() as conn, conn.cursor() as cur:
        cur.execute(stats_sql)
        stats_row = cur.fetchone() or (0, 0, 0, 0)
        cur.execute(category_sql)
        cat_rows = cur.fetchall()
        cur.execute(services_sql)
        svc_rows = cur.fetchall()

    return {
        "stats": {
            "total": int(stats_row[0] or 0),
            "active": int(stats_row[1] or 0),
            "minPrice": int(stats_row[2] or 0),
            "maxPrice": int(stats_row[3] or 0),
        },
        "byCategory": [
            {
                "category": None if row[0] is None else str(row[0]),
                "count": int(row[1] or 0),
                "minPrice": int(row[2] or 0),
                "maxPrice": int(row[3] or 0),
                "avgDurationMin": _round_half_up(row[4]),
            }
            for row in cat_rows
        ],
        "services": [
            {
                "id": int(row[0]),
                "name": str(row[1]),
                "slug": str(row[2]),
                "price": int(row[3]),
                "durationMin": int(row[4]),
                "description": "" if row[5] is None else str(row[5]),
                "category": None if row[6] is None else str(row[6]),
                "isActive": bool(row[7]),
            }
            for row in svc_rows
        ],
    }


def get_revenue_summary(
    from_date: str | None = None, to_date: str | None = None
) -> dict[str, Any]:
    """Return paid revenue summary matching Express PaymentRepository.revenueSummary."""
    clean_from = _validate_iso_date(from_date, "from")
    clean_to = _validate_iso_date(to_date, "to")

    clauses = ["status = 'paid'"]
    params: list[Any] = []
    if clean_from:
        clauses.append("paid_at >= %s")
        params.append(f"{clean_from} 00:00:00")
    if clean_to:
        clauses.append("paid_at <= %s")
        params.append(f"{clean_to} 23:59:59")
    where_sql = " AND ".join(clauses)

    agg_sql = (
        "SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM payments WHERE " + where_sql
    )
    pending_sql = "SELECT COUNT(*) FROM payments WHERE status <> 'paid'"
    method_sql = (
        "SELECT method, COUNT(*), COALESCE(SUM(amount), 0) "
        "FROM payments WHERE " + where_sql + " GROUP BY method"
    )

    with _connect() as conn, conn.cursor() as cur:
        cur.execute(agg_sql, tuple(params))
        agg_row = cur.fetchone() or (0, 0)
        cur.execute(pending_sql)
        pending_row = cur.fetchone() or (0,)
        cur.execute(method_sql, tuple(params))
        method_rows = cur.fetchall()

    return {
        "total_paid": int(agg_row[1] or 0),
        "count_paid": int(agg_row[0] or 0),
        "pending_count": int(pending_row[0] or 0),
        "by_method": [
            {
                "method": str(row[0]),
                "total": int(row[2] or 0),
                "count": int(row[1] or 0),
            }
            for row in method_rows
        ],
    }


def get_reservations_stats(days: int = 7) -> dict[str, Any]:
    """Return reservation counts by status and recent day matching Express stats()."""
    try:
        safe_days = int(days)
    except (TypeError, ValueError):
        safe_days = 7
    safe_days = max(1, min(safe_days, 365))
    since_str = (datetime.now(UTC).date() - timedelta(days=safe_days)).isoformat()

    total_sql = "SELECT COUNT(*) FROM reservations"
    status_sql = "SELECT status, COUNT(*) FROM reservations GROUP BY status"
    day_sql = (
        "SELECT date, COUNT(*), COALESCE(SUM(total), 0) "
        "FROM reservations WHERE date >= %s GROUP BY date ORDER BY date DESC"
    )

    with _connect() as conn, conn.cursor() as cur:
        cur.execute(total_sql)
        total_row = cur.fetchone() or (0,)
        cur.execute(status_sql)
        status_rows = cur.fetchall()
        cur.execute(day_sql, (since_str,))
        day_rows = cur.fetchall()

    return {
        "total": int(total_row[0] or 0),
        "by_status": [
            {"status": str(row[0]), "count": int(row[1] or 0)} for row in status_rows
        ],
        "by_day": [
            {
                "date": row[0].isoformat()
                if hasattr(row[0], "isoformat")
                else str(row[0]),
                "count": int(row[1] or 0),
                "total": int(row[2] or 0),
            }
            for row in day_rows
        ],
    }
