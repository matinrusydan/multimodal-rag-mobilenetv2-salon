"""Unit tests for the OpenAI-compatible gateway/router LLM provider."""

from __future__ import annotations

import asyncio
import hashlib
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from app import settings_loader
from app.config import Settings, settings
from app.rag import agent_service, openai_compatible, preflight, rag_service


def _configure_runtime_bundle(monkeypatch, tmp_path):
    rows = [
        {
            "id": "care:S01:v1",
            "file": "education/conditioner-by-hair-type.md",
            "section": "Kondisioner sesuai tipe rambut",
            "source_type": "official_professional_guidance",
            "text": "Gunakan kondisioner setelah keramas pada batang hingga ujung rambut.",
        }
    ]
    corpus_path = tmp_path / "corpus.json"
    corpus_path.write_bytes(json.dumps(rows).encode("utf-8"))
    register_path = tmp_path / "source-register.json"
    register_path.write_bytes(b"[]")
    manifest = {
        "contains_business_snapshot": False,
        "document_count": 1,
        "output_sha256": {
            file.name: hashlib.sha256(file.read_bytes()).hexdigest()
            for file in (corpus_path, register_path)
        },
    }
    (tmp_path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    for name, value in {
        "rag_corpus_file": corpus_path,
        "rag_runtime_corpus_file": corpus_path,
        "rag_retrieval_provider": "bm25_source_balanced",
        "rag_top_k": 5,
        "rag_live_services": False,
        "rag_context_strategy": "head",
        "rag_context_selection": "source_scoped",
        "rag_generation_timeout_seconds": 50.0,
        "web_fallback_enabled": False,
        "ai_llm_provider": "openai_compatible",
    }.items():
        monkeypatch.setattr(settings, name, value)


@pytest.mark.parametrize(
    ("raw_url", "expected"),
    [
        ("https://api.openai.com/v1", "https://api.openai.com/v1/chat/completions"),
        (
            "https://openrouter.ai/api/v1/",
            "https://openrouter.ai/api/v1/chat/completions",
        ),
        ("http://127.0.0.1:20128/v1/", "http://127.0.0.1:20128/v1/chat/completions"),
        (
            "https://gateway.example.test/proxy/v1/chat/completions/",
            "https://gateway.example.test/proxy/v1/chat/completions",
        ),
    ],
)
def test_chat_completions_url_normalization(raw_url: str, expected: str) -> None:
    assert openai_compatible.chat_completions_url(raw_url) == expected


@pytest.mark.parametrize(
    "bad_url", ["", "ftp://gateway.test/v1", "https://user:pass@gateway.test/v1"]
)
def test_chat_completions_url_rejects_invalid_urls(bad_url: str) -> None:
    with pytest.raises(RuntimeError, match="OPENAI_BASE_URL"):
        openai_compatible.chat_completions_url(bad_url)


@pytest.mark.parametrize(
    ("base_url", "api_key", "model", "expected"),
    [
        ("https://openrouter.ai/api/v1", "sk-secret", "gpt-4o-mini", True),
        ("https://openrouter.ai/api/v1", None, "gpt-4o-mini", False),
        ("http://127.0.0.1:20128/v1", None, "9router/gpt-4o-mini", True),
        ("http://localhost:20130/v1", "", "xrouter/chat", True),
        ("http://127.0.0.1:20128/v1", None, "", False),
        ("", "sk-secret", "gpt-4o-mini", False),
    ],
)
def test_available_rules(
    monkeypatch, base_url: str, api_key: str | None, model: str, expected: bool
) -> None:
    monkeypatch.setattr(settings, "openai_base_url", base_url)
    monkeypatch.setattr(settings, "openai_api_key", api_key)
    monkeypatch.setattr(settings, "openai_model", model)
    assert openai_compatible.available() is expected


@pytest.mark.asyncio
async def test_generate_sends_expected_request_and_parses_content(monkeypatch) -> None:
    monkeypatch.setattr(settings, "openai_base_url", "https://openrouter.ai/api/v1/")
    monkeypatch.setattr(settings, "openai_api_key", "sk-or-test-key")
    monkeypatch.setattr(settings, "openai_model", "openai/gpt-4o-mini")

    captured: dict = {}

    async def fake_post(self, url, *, headers=None, json=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "choices": [
                    {"message": {"content": "Gunakan kondisioner di ujung rambut. [1]"}}
                ]
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    reply = await openai_compatible.generate(
        [{"role": "user", "content": "Cara pakai kondisioner?"}]
    )

    assert reply == "Gunakan kondisioner di ujung rambut. [1]"
    assert captured["url"] == "https://openrouter.ai/api/v1/chat/completions"
    assert captured["headers"]["Authorization"] == "Bearer sk-or-test-key"
    assert captured["json"]["model"] == "openai/gpt-4o-mini"
    assert captured["json"]["messages"] == [
        {"role": "user", "content": "Cara pakai kondisioner?"}
    ]


@pytest.mark.asyncio
async def test_generate_handles_multipart_content_and_loopback_without_key(
    monkeypatch,
) -> None:
    monkeypatch.setattr(settings, "openai_base_url", "http://127.0.0.1:20128/v1")
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(settings, "openai_model", "local-router-model")

    captured: dict = {}

    async def fake_post(self, url, *, headers=None, json=None):
        captured["headers"] = headers
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "choices": [
                    {
                        "message": {
                            "content": [
                                {"type": "text", "text": "Bagian 1. "},
                                {"type": "text", "text": "Bagian 2."},
                            ]
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    reply = await openai_compatible.generate([{"role": "user", "content": "Uji"}])

    assert reply == "Bagian 1. Bagian 2."
    assert "Authorization" not in captured["headers"]


@pytest.mark.asyncio
@pytest.mark.parametrize("status_code", [401, 500])
async def test_generate_error_does_not_leak_api_key(
    monkeypatch, status_code: int
) -> None:
    secret_key = "sk-super-secret-value-never-leak"
    monkeypatch.setattr(settings, "openai_base_url", "https://gateway.example.test/v1")
    monkeypatch.setattr(settings, "openai_api_key", secret_key)
    monkeypatch.setattr(settings, "openai_model", "gpt-4o-mini")

    async def fake_post(self, url, *, headers=None, json=None):
        return SimpleNamespace(
            status_code=status_code,
            text=f"auth error with {secret_key}",
            json=lambda: {"error": {"message": secret_key}},
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    with pytest.raises(RuntimeError, match=f"HTTP {status_code}") as exc_info:
        await openai_compatible.generate([{"role": "user", "content": "Halo"}])
    assert secret_key not in str(exc_info.value)


def _base_production_env(monkeypatch) -> None:
    env = {
        "AI_ENV": "production",
        "AI_INTERNAL_TOKEN": "A9c5p2Z7q4W8r6T1u3I0o5P9s2D7f4G8",
        "AI_LLM_PROVIDER": "openai_compatible",
        "OPENAI_BASE_URL": "http://127.0.0.1:20128/v1",
        "OPENAI_MODEL": "gpt-4o-mini",
        "RAG_RETRIEVAL_PROVIDER": "bm25_source_balanced",
        "RAG_LIVE_SERVICES": "true",
        "RAG_RUNTIME_CORPUS_FILE": "./rag/runtime/test/corpus.json",
        "RAG_CONTEXT_SELECTION": "source_scoped",
    }
    for name, value in env.items():
        monkeypatch.setenv(name, value)


def test_production_config_accepts_openai_compatible(monkeypatch) -> None:
    _base_production_env(monkeypatch)
    cfg = Settings()
    assert cfg.production is True
    assert cfg.ai_llm_provider == "openai_compatible"
    assert cfg.openai_base_url == "http://127.0.0.1:20128/v1"
    assert cfg.openai_model == "gpt-4o-mini"


@pytest.mark.parametrize("missing", ["OPENAI_BASE_URL", "OPENAI_MODEL"])
def test_production_config_requires_openai_compatible_fields(
    monkeypatch, missing: str
) -> None:
    _base_production_env(monkeypatch)
    monkeypatch.delenv(missing)
    with pytest.raises(ValueError, match=missing):
        Settings()


@pytest.mark.parametrize(
    "bad_url", ["ftp://bad.host/v1", "https://user:pass@bad.host/v1", "not-a-url"]
)
def test_production_config_rejects_invalid_openai_base_url(
    monkeypatch, bad_url: str
) -> None:
    _base_production_env(monkeypatch)
    monkeypatch.setenv("OPENAI_BASE_URL", bad_url)
    with pytest.raises(ValueError, match="OPENAI_BASE_URL"):
        Settings()


@pytest.mark.asyncio
async def test_rag_service_uses_openai_compatible_and_records_trace(
    monkeypatch, tmp_path
) -> None:
    _configure_runtime_bundle(monkeypatch, tmp_path)
    monkeypatch.setattr(settings, "openai_base_url", "https://openrouter.ai/api/v1")
    monkeypatch.setattr(settings, "openai_api_key", "sk-test-token")
    monkeypatch.setattr(settings, "openai_model", "openai/gpt-4o-mini")
    mock_generate = AsyncMock(
        return_value="Gunakan kondisioner setelah keramas di batang rambut. [1]"
    )
    monkeypatch.setattr(openai_compatible, "generate", mock_generate)

    result = await rag_service.RagService().answer(
        "Bagaimana memakai kondisioner bilas untuk rambut kering?",
        live_services=False,
        include_trace=True,
    )

    mock_generate.assert_awaited_once()
    assert result["_trace"]["generation_status"] == "llm_success"
    assert result["_trace"]["generation_provider"] == "openai_compatible"
    assert result["_trace"]["actual_generation_model"] == "openai/gpt-4o-mini"
    assert result["_trace"]["model_policy"] == "pinned"
    assert result["sources"]


@pytest.mark.asyncio
async def test_rag_service_falls_back_to_markdown_when_remote_key_missing(
    monkeypatch, tmp_path
) -> None:
    _configure_runtime_bundle(monkeypatch, tmp_path)
    monkeypatch.setattr(settings, "openai_base_url", "https://openrouter.ai/api/v1")
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(settings, "openai_model", "openai/gpt-4o-mini")

    result = await rag_service.RagService().answer(
        "Bagaimana memakai kondisioner bilas untuk rambut kering?",
        live_services=False,
        include_trace=True,
    )

    assert result["_trace"]["generation_status"] == "offline_extracts"
    assert "Kondisioner sesuai tipe rambut" in result["reply"]
    assert "education/conditioner-by-hair-type" not in result["reply"]


@pytest.mark.asyncio
async def test_rag_service_falls_back_on_gateway_timeout(monkeypatch, tmp_path) -> None:
    _configure_runtime_bundle(monkeypatch, tmp_path)
    monkeypatch.setattr(settings, "openai_base_url", "https://openrouter.ai/api/v1")
    monkeypatch.setattr(settings, "openai_api_key", "sk-test-token")
    monkeypatch.setattr(settings, "openai_model", "openai/gpt-4o-mini")
    monkeypatch.setattr(settings, "rag_generation_timeout_seconds", 0.01)

    async def slow_generate(*args, **kwargs):
        await asyncio.sleep(1.0)
        return "terlambat"

    monkeypatch.setattr(openai_compatible, "generate", slow_generate)

    result = await rag_service.RagService().answer(
        "Bagaimana memakai kondisioner bilas untuk rambut kering?",
        live_services=False,
        include_trace=True,
    )

    assert result["_trace"]["generation_status"] == "llm_error_offline_fallback"
    assert "Kondisioner sesuai tipe rambut" in result["reply"]
    assert "education/conditioner-by-hair-type" not in result["reply"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("api_key", "expected_ok"),
    [
        ("sk-never-leak-this-key", True),
        (None, False),
    ],
)
async def test_preflight_checks_openai_compatible_without_leaking_secret(
    monkeypatch, tmp_path, api_key: str | None, expected_ok: bool
) -> None:
    _configure_runtime_bundle(monkeypatch, tmp_path)
    monkeypatch.setattr(settings, "openai_base_url", "https://openrouter.ai/api/v1")
    monkeypatch.setattr(settings, "openai_api_key", api_key)
    monkeypatch.setattr(settings, "openai_model", "openai/gpt-4o-mini")

    report = await preflight.check(check_catalog=False)
    checks = {item["name"]: item for item in report["checks"]}
    gen = checks["generation_configuration"]

    assert gen["provider"] == "openai_compatible"
    assert gen["ok"] is expected_ok
    assert gen["base_url_configured"] is True
    assert gen["model_configured"] is True
    assert gen["api_key_configured"] is (api_key is not None)
    if api_key:
        assert api_key not in json.dumps(report)


@pytest.mark.asyncio
async def test_agent_service_runs_openai_compatible_tool_call(monkeypatch) -> None:
    monkeypatch.setattr(settings, "ai_llm_provider", "openai_compatible")
    monkeypatch.setattr(settings, "openai_base_url", "http://127.0.0.1:20128/v1")
    monkeypatch.setattr(settings, "openai_api_key", None)
    monkeypatch.setattr(settings, "openai_model", "9router-model")

    svc = agent_service.AgentService()
    monkeypatch.setattr(
        svc,
        "_retrieve_context",
        AsyncMock(return_value=["Signature Hair Spa: Rp325.000"]),
    )
    monkeypatch.setattr(
        agent_service, "execute_tool", AsyncMock(return_value={"ok": True, "count": 6})
    )

    calls = iter(
        [
            {
                "role": "assistant",
                "content": "",
                "tool_calls": [
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {"name": "get_services_summary", "arguments": "{}"},
                    }
                ],
            },
            {"role": "assistant", "content": "Saat ini tersedia 6 layanan aktif."},
        ]
    )

    async def fake_completion(*args, **kwargs):
        return next(calls)

    monkeypatch.setattr(openai_compatible, "chat_completion", fake_completion)
    res = await svc.answer("Ada berapa layanan aktif?")

    assert res["reply"] == "Saat ini tersedia 6 layanan aktif."
    assert len(res["toolTrace"]) == 1
    assert res["toolTrace"][0]["tool"] == "get_services_summary"


@pytest.mark.asyncio
async def test_resolve_model_name_applies_prefix_without_duplication(
    monkeypatch,
) -> None:
    assert openai_compatible.normalize_prefix(" /oc-prod/ ") == "oc-prod"
    assert (
        openai_compatible.resolve_model_name("gpt-4o-mini", "oc-prod")
        == "oc-prod/gpt-4o-mini"
    )
    assert (
        openai_compatible.resolve_model_name("oc-prod/gpt-4o-mini", "oc-prod")
        == "oc-prod/gpt-4o-mini"
    )
    assert openai_compatible.resolve_model_name("gpt-4o-mini", "") == "gpt-4o-mini"

    monkeypatch.setattr(settings, "openai_base_url", "https://gateway.example.test/v1")
    monkeypatch.setattr(settings, "openai_api_key", "sk-prefix-test")
    monkeypatch.setattr(settings, "openai_model_prefix", "oc-prod")
    monkeypatch.setattr(settings, "openai_model", "gpt-4o-mini")

    captured: dict = {}

    async def fake_post(self, url, *, headers=None, json=None):
        captured["json"] = json
        return SimpleNamespace(
            status_code=200,
            json=lambda: {"choices": [{"message": {"content": "Halo!"}}]},
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    reply = await openai_compatible.generate(
        [{"role": "user", "content": "Tes prefix"}]
    )
    assert reply == "Halo!"
    assert captured["json"]["model"] == "oc-prod/gpt-4o-mini"


def test_effective_config_prefers_db_override_and_falls_back_to_env(
    monkeypatch,
) -> None:
    monkeypatch.setattr(settings, "openai_base_url", "https://env.example.test/v1")
    monkeypatch.setattr(settings, "openai_api_key", "sk-env")
    monkeypatch.setattr(settings, "openai_model_prefix", "env-prefix")
    monkeypatch.setattr(settings, "openai_model", "env-model")

    monkeypatch.setattr(settings_loader, "openai_compatible_config", lambda: None)
    env_cfg = openai_compatible.effective_config()
    assert env_cfg == {
        "base_url": "https://env.example.test/v1",
        "api_key": "sk-env",
        "model_prefix": "env-prefix",
        "model": "env-model",
        "resolved_model": "env-prefix/env-model",
    }

    monkeypatch.setattr(
        settings_loader,
        "openai_compatible_config",
        lambda: {
            "base_url": "https://db.example.test/v1",
            "api_key": "sk-db-secret",
            "model_prefix": "xr",
            "model": "claude-sonnet-4",
        },
    )
    db_cfg = openai_compatible.effective_config()
    assert db_cfg["resolved_model"] == "xr/claude-sonnet-4"
    assert db_cfg["api_key"] == "sk-db-secret"

    monkeypatch.setattr(
        settings_loader,
        "openai_compatible_config",
        lambda: {
            "base_url": "https://openrouter.ai/api/v1",
            "api_key": "sk-or",
            "model_prefix": "",
            "model": "openai/gpt-4o-mini",
        },
    )
    cleared_prefix_cfg = openai_compatible.effective_config()
    assert cleared_prefix_cfg["model_prefix"] == ""
    assert cleared_prefix_cfg["resolved_model"] == "openai/gpt-4o-mini"


@pytest.mark.asyncio
async def test_preflight_reports_prefix_and_db_override_without_leaking_key(
    monkeypatch, tmp_path
) -> None:
    _configure_runtime_bundle(monkeypatch, tmp_path)
    monkeypatch.setattr(
        settings_loader,
        "openai_compatible_config",
        lambda: {
            "base_url": "https://xrouter.example.test/v1",
            "api_key": "sk-db-never-leak-this",
            "model_prefix": "xr-prod",
            "model": "gpt-4o-mini",
        },
    )

    report = await preflight.check(check_catalog=False)
    checks = {item["name"]: item for item in report["checks"]}
    gen = checks["generation_configuration"]

    assert gen["ok"] is True
    assert gen["base_url_configured"] is True
    assert gen["model_configured"] is True
    assert gen["model_prefix_configured"] is True
    assert gen["api_key_configured"] is True
    assert "sk-db-never-leak-this" not in json.dumps(report)


@pytest.mark.asyncio
async def test_chat_completion_retries_once_on_503_for_generic_gateway(
    monkeypatch,
) -> None:
    monkeypatch.setattr(settings, "openai_base_url", "https://gateway.example.test/v1")
    monkeypatch.setattr(settings, "openai_api_key", "sk-secret-retry-never-leak")
    monkeypatch.setattr(settings, "openai_model_prefix", "")
    monkeypatch.setattr(settings, "openai_model", "gpt-4o-mini")
    monkeypatch.setattr(settings_loader, "openai_compatible_config", lambda: None)

    attempts: list[str] = []

    async def fake_post(self, url, *, headers=None, json=None):
        attempts.append(json["model"])
        if len(attempts) == 1:
            return SimpleNamespace(status_code=503, text="overloaded", json=lambda: {})
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "choices": [{"message": {"content": "Berhasil setelah retry."}}]
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    reply = await openai_compatible.generate([{"role": "user", "content": "Halo"}])
    assert reply == "Berhasil setelah retry."
    assert len(attempts) == 2


@pytest.mark.asyncio
async def test_gemini_openai_gateway_falls_back_on_503_and_tracks_cooldown(
    monkeypatch,
) -> None:
    openai_compatible.clear_cooldowns()
    try:
        monkeypatch.setattr(
            settings,
            "openai_base_url",
            "https://generativelanguage.googleapis.com/v1beta/openai",
        )
        monkeypatch.setattr(settings, "openai_api_key", "AIza-test-key")
        monkeypatch.setattr(settings, "openai_model_prefix", "")
        monkeypatch.setattr(settings, "openai_model", "gemini-3.1-flash-lite")
        monkeypatch.setattr(settings_loader, "openai_compatible_config", lambda: None)

        seen_models: list[str] = []

        async def fake_post(self, url, *, headers=None, json=None):
            seen_models.append(json["model"])
            if json["model"] == "gemini-3.1-flash-lite":
                return SimpleNamespace(
                    status_code=503, text="high demand", json=lambda: {}
                )
            return SimpleNamespace(
                status_code=200,
                json=lambda: {
                    "choices": [{"message": {"content": "Jawaban dari fallback."}}]
                },
            )

        monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

        reply1 = await openai_compatible.generate(
            [{"role": "user", "content": "Tes 1"}]
        )
        assert reply1 == "Jawaban dari fallback."
        assert seen_models == ["gemini-3.1-flash-lite", "gemini-3-flash-preview"]

        seen_models.clear()
        reply2 = await openai_compatible.generate(
            [{"role": "user", "content": "Tes 2"}]
        )
        assert reply2 == "Jawaban dari fallback."
        assert seen_models == ["gemini-3-flash-preview"]

        settings_loader.invalidate()
        seen_models.clear()
        reply3 = await openai_compatible.generate(
            [{"role": "user", "content": "Tes 3"}]
        )
        assert reply3 == "Jawaban dari fallback."
        assert seen_models == ["gemini-3.1-flash-lite", "gemini-3-flash-preview"]
    finally:
        openai_compatible.clear_cooldowns()


@pytest.mark.asyncio
async def test_agent_service_retrieves_runtime_corpus_and_live_services(
    monkeypatch, tmp_path
) -> None:
    _configure_runtime_bundle(monkeypatch, tmp_path)
    monkeypatch.setattr(
        settings, "rag_corpus_file", tmp_path / "missing" / "corpus.json"
    )
    monkeypatch.setattr(settings, "rag_live_services", True)

    from app.rag import live_services

    monkeypatch.setattr(
        live_services,
        "load_services",
        AsyncMock(
            return_value=[
                {
                    "id": "live:services:1",
                    "source_type": "db",
                    "file": "services.live.json",
                    "section": "Signature Hair Spa",
                    "fields": {"name": "Signature Hair Spa"},
                    "text": "Layanan aktif: Signature Hair Spa\nHarga reguler: Rp325,000\nPerawatan rambut kering.",
                }
            ]
        ),
    )

    contexts = await agent_service.AgentService()._retrieve_context(
        "Signature Hair Spa untuk rambut kering"
    )
    assert contexts
    joined = "\n".join(contexts)
    assert "Signature Hair Spa" in joined


@pytest.mark.asyncio
async def test_agent_service_preserves_extra_content_on_tool_calls(monkeypatch) -> None:
    monkeypatch.setattr(settings, "ai_llm_provider", "openai_compatible")
    svc = agent_service.AgentService()
    monkeypatch.setattr(
        agent_service, "execute_tool", AsyncMock(return_value={"ok": True, "count": 6})
    )

    recorded_turns: list[list[dict]] = []
    calls = iter(
        [
            {
                "role": "assistant",
                "content": "",
                "extra_content": {"google": {"thought_signature": "sig-123"}},
                "tool_calls": [
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {"name": "get_services_summary", "arguments": "{}"},
                    }
                ],
            },
            {"role": "assistant", "content": "Ada 6 layanan aktif."},
        ]
    )

    async def fake_completion(messages, *args, **kwargs):
        recorded_turns.append([dict(m) for m in messages])
        return next(calls)

    monkeypatch.setattr(openai_compatible, "chat_completion", fake_completion)
    res = await svc._call_openai_compatible_with_tools("Ada berapa layanan?", [], [])
    assert res["reply"] == "Ada 6 layanan aktif."
    assert len(recorded_turns) == 2
    assistant_echo = recorded_turns[1][2]
    assert assistant_echo["extra_content"] == {
        "google": {"thought_signature": "sig-123"}
    }


def _gemini_gateway(monkeypatch, model: str) -> None:
    monkeypatch.setattr(
        settings,
        "openai_base_url",
        "https://generativelanguage.googleapis.com/v1beta/openai",
    )
    monkeypatch.setattr(settings, "openai_api_key", "AIza-test-key")
    monkeypatch.setattr(settings, "openai_model_prefix", "")
    monkeypatch.setattr(settings, "openai_model", model)
    monkeypatch.setattr(settings_loader, "openai_compatible_config", lambda: None)


def _completion(content: str, finish_reason: str = "stop") -> SimpleNamespace:
    return SimpleNamespace(
        status_code=200,
        json=lambda: {
            "choices": [
                {"message": {"content": content}, "finish_reason": finish_reason}
            ]
        },
    )


@pytest.mark.asyncio
async def test_generate_asks_gemini_for_minimal_reasoning_only(monkeypatch) -> None:
    openai_compatible.clear_cooldowns()
    sent: list[dict] = []

    async def fake_post(self, url, *, headers=None, json=None):
        sent.append(json)
        return _completion("Jawaban utuh.")

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)

    _gemini_gateway(monkeypatch, "gemini-3-flash-preview")
    await openai_compatible.generate([{"role": "user", "content": "Tes"}])
    assert sent[-1]["reasoning_effort"] == "minimal"

    monkeypatch.setattr(settings, "openai_base_url", "https://openrouter.ai/api/v1")
    monkeypatch.setattr(settings, "openai_model", "openai/gpt-4o-mini")
    await openai_compatible.generate([{"role": "user", "content": "Tes"}])
    assert "reasoning_effort" not in sent[-1]


@pytest.mark.asyncio
async def test_gemini_gateway_skips_cut_off_reply_and_model_rejecting_effort(
    monkeypatch,
) -> None:
    openai_compatible.clear_cooldowns()
    try:
        _gemini_gateway(monkeypatch, "gemini-3-flash-preview")
        seen: list[tuple[str, str | None]] = []

        async def fake_post(self, url, *, headers=None, json=None):
            seen.append((json["model"], json.get("reasoning_effort")))
            if json["model"] == "gemini-3-flash-preview":
                return _completion("Selalu gunakan kond", finish_reason="length")
            if json["model"] == "gemini-flash-lite-latest":
                return SimpleNamespace(status_code=400, text="invalid", json=lambda: {})
            return _completion("Jawaban utuh.")

        monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
        reply = await openai_compatible.generate([{"role": "user", "content": "Tes"}])

        assert reply == "Jawaban utuh."
        assert seen == [
            ("gemini-3-flash-preview", "minimal"),
            ("gemini-flash-lite-latest", "minimal"),
            ("gemini-3.1-flash-lite-preview", "minimal"),
        ]
    finally:
        openai_compatible.clear_cooldowns()


@pytest.mark.asyncio
async def test_generate_raises_when_every_reply_is_cut_off(monkeypatch) -> None:
    openai_compatible.clear_cooldowns()

    async def cut_off(self, url, *, headers=None, json=None):
        return _completion("Selalu gunakan kond", finish_reason="length")

    monkeypatch.setattr(httpx.AsyncClient, "post", cut_off)
    try:
        _gemini_gateway(monkeypatch, "gemini-3-flash-preview")
        with pytest.raises(RuntimeError, match="cut off"):
            await openai_compatible.generate([{"role": "user", "content": "Tes"}])

        monkeypatch.setattr(settings, "openai_base_url", "https://openrouter.ai/api/v1")
        monkeypatch.setattr(settings, "openai_model", "openai/gpt-4o-mini")
        with pytest.raises(RuntimeError, match="cut off"):
            await openai_compatible.generate([{"role": "user", "content": "Tes"}])
    finally:
        openai_compatible.clear_cooldowns()


@pytest.mark.asyncio
async def test_chat_completion_defaults_are_unchanged_for_other_callers(
    monkeypatch,
) -> None:
    openai_compatible.clear_cooldowns()
    _gemini_gateway(monkeypatch, "gemini-3-flash-preview")
    sent: list[dict] = []

    async def fake_post(self, url, *, headers=None, json=None):
        sent.append(json)
        return _completion("Sebagian", finish_reason="length")

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    message = await openai_compatible.chat_completion(
        [{"role": "user", "content": "Tes"}]
    )

    assert message["content"] == "Sebagian"
    assert "reasoning_effort" not in sent[0]
    assert len(sent) == 1


@pytest.mark.asyncio
async def test_rag_service_never_shows_a_cut_off_reply(monkeypatch, tmp_path) -> None:
    _configure_runtime_bundle(monkeypatch, tmp_path)
    _gemini_gateway(monkeypatch, "gemini-3-flash-preview")
    openai_compatible.clear_cooldowns()

    async def cut_off(self, url, *, headers=None, json=None):
        return _completion("Selalu gunakan kond", finish_reason="length")

    monkeypatch.setattr(httpx.AsyncClient, "post", cut_off)
    try:
        result = await rag_service.RagService().answer(
            "Bagaimana memakai kondisioner bilas untuk rambut kering?",
            live_services=False,
            include_trace=True,
        )
    finally:
        openai_compatible.clear_cooldowns()

    assert result["_trace"]["generation_status"] == "llm_error_offline_fallback"
    assert "Selalu gunakan kond" not in result["reply"]
    assert "Kondisioner sesuai tipe rambut" in result["reply"]
