"""OpenAI-compatible chat completions client for flexible gateway/router providers."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any
from urllib.parse import urlsplit

import httpx

from app import settings_loader
from app.config import settings

logger = logging.getLogger(__name__)

_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
_RETRIABLE_STATUSES = frozenset({429, 502, 503, 504})
_GEMINI_OPENAI_HOST = "generativelanguage.googleapis.com"
_GEMINI_FALLBACK_MODELS = (
    "gemini-3-flash-preview",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite-preview",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
)
# Gemini 3 thinks by default (gemini-3-flash-preview at "high") and the thinking
# counts against max_tokens: with 900 tokens the consult reply kept about 35
# tokens of answer and stopped mid-word. "minimal" is the lowest level Gemini 3
# accepts; thinking cannot be switched off there.
GEMINI_ANSWER_REASONING_EFFORT = "minimal"
_MODEL_COOLDOWN: dict[tuple[str, str], float] = {}
_COOLDOWN_SECONDS = 60.0


def clear_cooldowns() -> None:
    """Reset transient per-model cooldown state."""
    _MODEL_COOLDOWN.clear()


def _model_key(url: str, model_name: str) -> tuple[str, str]:
    clean_model = model_name.strip().lstrip("/").removeprefix("models/")
    return ((urlsplit(url).hostname or "").lower(), clean_model)


def _model_in_cooldown(url: str, model_name: str) -> bool:
    deadline = _MODEL_COOLDOWN.get(_model_key(url, model_name))
    if deadline is None:
        return False
    if time.monotonic() >= deadline:
        _MODEL_COOLDOWN.pop(_model_key(url, model_name), None)
        return False
    return True


def _mark_cooldown(url: str, model_name: str) -> None:
    _MODEL_COOLDOWN[_model_key(url, model_name)] = time.monotonic() + _COOLDOWN_SECONDS


def _candidate_models(url: str, chosen_model: str) -> list[str]:
    if (urlsplit(url).hostname or "").lower() != _GEMINI_OPENAI_HOST:
        return [chosen_model]
    seen: set[str] = set()
    ordered: list[str] = []
    for raw in (chosen_model, *_GEMINI_FALLBACK_MODELS):
        clean = raw.strip().lstrip("/")
        dedup_key = clean.removeprefix("models/")
        if not clean or dedup_key in seen:
            continue
        seen.add(dedup_key)
        ordered.append(clean)
    ready = [m for m in ordered if not _model_in_cooldown(url, m)]
    cooling = [m for m in ordered if _model_in_cooldown(url, m)]
    return ready + cooling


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


def _finish_reason(response: Any) -> str | None:
    """Return the first choice's finish_reason, or None when it is not readable."""
    try:
        data = response.json()
    except ValueError:
        return None
    choices = data.get("choices") if isinstance(data, dict) else None
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
        return None
    reason = choices[0].get("finish_reason")
    return reason if isinstance(reason, str) else None


async def chat_completion(
    messages: list[dict[str, Any]],
    *,
    model: str | None = None,
    tools: list[dict[str, Any]] | None = None,
    max_tokens: int = 900,
    temperature: float = 0.4,
    gemini_reasoning_effort: str | None = None,
    reject_truncated: bool = False,
) -> dict[str, Any]:
    """Send a chat completion request to any OpenAI-compatible `/chat/completions` gateway.

    Args:
        messages: Chat messages in OpenAI format.
        model: Model name before the configured prefix; defaults to the config.
        tools: Optional tool definitions.
        max_tokens: Output token limit; on Gemini it also covers thinking tokens.
        temperature: Sampling temperature.
        gemini_reasoning_effort: Sent only to Gemini's endpoint. A model that
            rejects it with HTTP 400 is skipped in favour of the next candidate.
        reject_truncated: Treat a reply that stopped at max_tokens as a failure.
            Gemini's endpoint then tries the next model; other gateways raise.

    Returns:
        The first choice's message object.
    """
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

    candidates = _candidate_models(url, chosen_model)
    is_gemini_gateway = (urlsplit(url).hostname or "").lower() == _GEMINI_OPENAI_HOST
    timeout = (
        httpx.Timeout(20.0, connect=10.0)
        if is_gemini_gateway
        else httpx.Timeout(45.0, connect=15.0)
    )

    res: Any | None = None
    last_error: RuntimeError | None = None

    async with httpx.AsyncClient(timeout=timeout) as client:
        if is_gemini_gateway:
            for candidate in candidates:
                candidate_payload = {**payload, "model": candidate}
                if gemini_reasoning_effort:
                    candidate_payload["reasoning_effort"] = gemini_reasoning_effort
                try:
                    attempt_res = await client.post(
                        url, headers=headers, json=candidate_payload
                    )
                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    _mark_cooldown(url, candidate)
                    logger.warning(
                        "Gemini OpenAI-compatible timeout/error model=%s (%s)",
                        candidate,
                        type(exc).__name__,
                    )
                    last_error = RuntimeError(
                        "OpenAI-compatible request timed out or failed to connect"
                    )
                    continue

                if attempt_res.status_code in _RETRIABLE_STATUSES:
                    if attempt_res.status_code in {429, 503}:
                        _mark_cooldown(url, candidate)
                    logger.warning(
                        "Gemini OpenAI-compatible retriable failure model=%s HTTP %d",
                        candidate,
                        attempt_res.status_code,
                    )
                    last_error = RuntimeError(
                        f"OpenAI-compatible request failed (HTTP {attempt_res.status_code})"
                    )
                    continue

                if attempt_res.status_code == 400 and gemini_reasoning_effort:
                    logger.warning(
                        "Gemini OpenAI-compatible model=%s rejected reasoning_effort=%s",
                        candidate,
                        gemini_reasoning_effort,
                    )
                    last_error = RuntimeError(
                        "OpenAI-compatible request failed (HTTP 400)"
                    )
                    continue

                if attempt_res.status_code >= 400:
                    raise RuntimeError(
                        f"OpenAI-compatible request failed (HTTP {attempt_res.status_code})"
                    )

                if reject_truncated and _finish_reason(attempt_res) == "length":
                    logger.warning(
                        "Gemini OpenAI-compatible model=%s stopped at max_tokens=%d",
                        candidate,
                        max_tokens,
                    )
                    last_error = RuntimeError(
                        "OpenAI-compatible answer was cut off at max_tokens"
                    )
                    continue

                res = attempt_res
                break
        else:
            for attempt in range(2):
                try:
                    attempt_res = await client.post(url, headers=headers, json=payload)
                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    logger.warning(
                        "OpenAI-compatible timeout/error attempt=%d (%s)",
                        attempt + 1,
                        type(exc).__name__,
                    )
                    last_error = RuntimeError(
                        "OpenAI-compatible request timed out or failed to connect"
                    )
                    if attempt == 0:
                        await asyncio.sleep(0.4)
                        continue
                    break

                if attempt_res.status_code in _RETRIABLE_STATUSES:
                    logger.warning(
                        "OpenAI-compatible retriable failure attempt=%d HTTP %d",
                        attempt + 1,
                        attempt_res.status_code,
                    )
                    last_error = RuntimeError(
                        f"OpenAI-compatible request failed (HTTP {attempt_res.status_code})"
                    )
                    if attempt == 0:
                        await asyncio.sleep(0.4)
                        continue
                    break

                if attempt_res.status_code >= 400:
                    raise RuntimeError(
                        f"OpenAI-compatible request failed (HTTP {attempt_res.status_code})"
                    )

                res = attempt_res
                break

    if res is None:
        raise last_error or RuntimeError("OpenAI-compatible request failed")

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
    if reject_truncated and first.get("finish_reason") == "length":
        raise RuntimeError("OpenAI-compatible answer was cut off at max_tokens")

    return message


async def generate(
    messages: list[dict[str, Any]],
    *,
    model: str | None = None,
    max_tokens: int = 900,
) -> str:
    """Generate assistant text via an OpenAI-compatible `/chat/completions` gateway.

    A reply cut off at max_tokens raises instead of reaching the customer.
    """
    message = await chat_completion(
        messages,
        model=model,
        max_tokens=max_tokens,
        gemini_reasoning_effort=GEMINI_ANSWER_REASONING_EFFORT,
        reject_truncated=True,
    )
    text = extract_message_content(message).strip()
    if not text:
        raise RuntimeError("OpenAI-compatible provider returned empty answer")
    return text
