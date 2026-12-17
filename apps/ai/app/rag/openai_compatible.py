"""OpenAI-compatible chat completions client for flexible gateway/router providers."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import httpx

from app import settings_loader
from app.config import settings

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})


def normalize_prefix(prefix: str | None) -> str:
    """Normalize provider model prefix (e.g. '/oc-prod/' -> 'oc-prod')."""
    return (prefix or "").strip().strip("/")


def _join_prefix_and_model(prefix: str | None, model: str | None) -> str:
    clean_prefix = normalize_prefix(prefix)
    clean_model = (model or "").strip().lstrip("/")
    if not clean_model:
        return ""
    if not clean_prefix or clean_model.startswith(f"{clean_prefix}/"):
        return clean_model
    return f"{clean_prefix}/{clean_model}"


def effective_config() -> dict[str, str | None]:
    """Resolve effective OpenAI-compatible config: admin DB override > env settings."""
    db: dict[str, str] | None = None
    try:
        db = settings_loader.openai_compatible_config()
    except Exception:
        db = None

    base_url = (
        ((db.get("base_url") if db else "") or settings.openai_base_url or "")
        .strip()
        .rstrip("/")
    )
    api_key = (
        (db.get("api_key") if db else "") or settings.openai_api_key or ""
    ).strip() or None
    model = ((db.get("model") if db else "") or settings.openai_model or "").strip()

    has_db_gateway = bool(db and (db.get("base_url") or db.get("model")))
    raw_prefix = (
        db.get("model_prefix", "")
        if has_db_gateway
        else (
            db.get("model_prefix")
            if db and db.get("model_prefix")
            else getattr(settings, "openai_model_prefix", "")
        )
    )
    model_prefix = normalize_prefix(raw_prefix)
    resolved_model = _join_prefix_and_model(model_prefix, model)

    return {
        "base_url": base_url,
        "api_key": api_key,
        "model_prefix": model_prefix,
        "model": model,
        "resolved_model": resolved_model,
    }


def resolve_model_name(
    model: str | None = None,
    prefix: str | None = None,
) -> str:
    """Resolve final model identifier with prefix applied without double prefixing."""
    if model is not None and prefix is not None:
        return _join_prefix_and_model(prefix, model)
    cfg = effective_config()
    eff_prefix = (
        normalize_prefix(prefix) if prefix is not None else (cfg["model_prefix"] or "")
    )
    eff_model = model if model is not None else (cfg["model"] or "")
    return _join_prefix_and_model(eff_prefix, eff_model)


def _normalized_base_url(base_url: str | None = None) -> str:
    if base_url is not None:
        return base_url.strip().rstrip("/")
    return (effective_config()["base_url"] or "").strip().rstrip("/")


def _is_valid_http_url(url: str) -> bool:
    parsed = urlsplit(url)
    return (
        parsed.scheme in {"http", "https"}
        and bool(parsed.hostname)
        and not parsed.username
        and not parsed.password
        and not parsed.query
        and not parsed.fragment
    )


def _is_loopback(url: str) -> bool:
    hostname = (urlsplit(url).hostname or "").lower()
    return hostname in _LOOPBACK_HOSTS


def chat_completions_url(base_url: str | None = None) -> str:
    """Return the normalized `/chat/completions` endpoint URL."""
    normalized = _normalized_base_url(base_url)
    if not normalized or not _is_valid_http_url(normalized):
        raise RuntimeError("OPENAI_BASE_URL tidak valid atau belum dikonfigurasi")
    if normalized.endswith("/chat/completions"):
        return normalized
    return f"{normalized}/chat/completions"


def available() -> bool:
    """Return True when the OpenAI-compatible provider has enough config to attempt a call."""
    cfg = effective_config()
    base_url = cfg["base_url"] or ""
    model = cfg["resolved_model"] or ""
    if not base_url or not model or not _is_valid_http_url(base_url):
        return False
    return bool(cfg["api_key"]) or _is_loopback(base_url)


def extract_message_content(message: dict[str, Any]) -> str:
    """Extract plain assistant text from an OpenAI-compatible message object."""
    content = message.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                text = item.get("text")
                if isinstance(text, str):
                    parts.append(text)
        return "".join(parts)
    return ""


async def chat_completion(
    messages: list[dict[str, Any]],
    *,
    model: str | None = None,
    tools: list[dict[str, Any]] | None = None,
    max_tokens: int = 900,
    temperature: float = 0.4,
) -> dict[str, Any]:
    """Send a chat completion request to any OpenAI-compatible `/chat/completions` gateway."""
    cfg = effective_config()
    url = chat_completions_url(cfg["base_url"] or "")
    chosen_model = (
        _join_prefix_and_model(cfg["model_prefix"], model)
        if model is not None
        else (cfg["resolved_model"] or "")
    )
    if not chosen_model:
        raise RuntimeError("OPENAI_MODEL belum dikonfigurasi")

    headers: dict[str, str] = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if cfg["api_key"]:
        headers["Authorization"] = f"Bearer {cfg['api_key']}"

    payload: dict[str, Any] = {
        "model": chosen_model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
    }
    if tools:
        payload["tools"] = tools

    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=15.0)) as client:
        res = await client.post(url, headers=headers, json=payload)

    if res.status_code >= 400:
        raise RuntimeError(f"OpenAI-compatible request failed (HTTP {res.status_code})")

    try:
        data = res.json()
    except ValueError as exc:
        raise RuntimeError("OpenAI-compatible response is not valid JSON") from exc

    choices = data.get("choices") if isinstance(data, dict) else None
    if not isinstance(choices, list) or not choices:
        raise RuntimeError("OpenAI-compatible response missing choices")

    first = choices[0]
    message = first.get("message") if isinstance(first, dict) else None
    if not isinstance(message, dict):
        raise RuntimeError("OpenAI-compatible response missing message")

    return message


async def generate(
    messages: list[dict[str, Any]],
    *,
    model: str | None = None,
    max_tokens: int = 900,
) -> str:
    """Generate assistant text via an OpenAI-compatible `/chat/completions` gateway."""
    message = await chat_completion(messages, model=model, max_tokens=max_tokens)
    text = extract_message_content(message).strip()
    if not text:
        raise RuntimeError("OpenAI-compatible provider returned empty answer")
    return text
