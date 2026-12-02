"""OpenAI-compatible chat completions client for flexible gateway/router providers."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import httpx

from app.config import settings

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})


def _normalized_base_url(base_url: str | None = None) -> str:
    return (
        (base_url if base_url is not None else settings.openai_base_url)
        .strip()
        .rstrip("/")
    )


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
    base_url = _normalized_base_url()
    model = settings.openai_model.strip()
    if not base_url or not model or not _is_valid_http_url(base_url):
        return False
    return bool(settings.openai_api_key) or _is_loopback(base_url)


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
    url = chat_completions_url()
    chosen_model = (model or settings.openai_model).strip()
    if not chosen_model:
        raise RuntimeError("OPENAI_MODEL belum dikonfigurasi")

    headers: dict[str, str] = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    if settings.openai_api_key:
        headers["Authorization"] = f"Bearer {settings.openai_api_key}"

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
