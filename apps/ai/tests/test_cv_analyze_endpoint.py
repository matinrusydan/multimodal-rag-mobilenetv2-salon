"""Tests for the unified Phase 4 hierarchical CV /ai/analyze endpoint."""

from __future__ import annotations

import io
from pathlib import Path

import httpx
from PIL import Image
import pytest

from app.main import app


def _dummy_png_bytes(width: int = 300, height: int = 400) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=(110, 75, 45)).save(buf, format="PNG")
    return buf.getvalue()


@pytest.mark.asyncio
async def test_analyze_rejects_invalid_mimetype():
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        res = await client.post(
            "/ai/analyze",
            files={"image": ("doc.txt", b"hello", "text/plain")},
        )
    assert res.status_code == 400
    assert "Format gambar" in res.json()["detail"]


@pytest.mark.asyncio
async def test_analyze_rejects_small_image():
    small_png = _dummy_png_bytes(100, 100)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        res = await client.post(
            "/ai/analyze",
            files={"image": ("small.png", small_png, "image/png")},
        )
    assert res.status_code == 400


@pytest.mark.asyncio
async def test_analyze_runs_hierarchical_pipeline_on_sample_image():
    sample = (
        Path(__file__).resolve().parents[3]
        / "datasets"
        / "01_figaro1k_manual"
        / "images"
        / "lurus"
        / "00001.jpg"
    )
    if not sample.exists():
        pytest.skip("Sample dataset image not present locally")

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        res = await client.post(
            "/ai/analyze",
            files={"image": ("00001.jpg", sample.read_bytes(), "image/jpeg")},
        )
    assert res.status_code == 200
    payload = res.json()["data"]
    assert payload["hairType"]["label"] in {
        "lurus",
        "bergelombang",
        "keriting",
        "sangat-keriting",
    }
    assert payload["hairLength"]["label"] in {
        "pendek",
        "pendek-menengah",
        "menengah",
        "panjang",
    }
    assert "hairFeatures" in payload
    assert "tiedHair" in payload
    assert "geometry" in payload
    assert "probabilities" in payload["geometry"]
    assert set(payload["geometry"]["probabilities"].keys()).issubset(
        {"lurus", "bergelombang", "keriting", "sangat-keriting"}
    )
    assert payload["status"] in {"ok", "low_confidence"}


@pytest.fixture
def isolated_hierarchical_env(monkeypatch):
    from app.cv import hierarchical

    for env_name in (
        "MODEL_TYPE_PATH",
        "CV_TYPE_ONNX",
        "MODEL_SEG_PATH",
        "CV_SEG_ONNX",
        "MODEL_PERSON_PATH",
        "CV_PERSON_ONNX",
        "CV_WEIGHTS_DIR",
    ):
        monkeypatch.delenv(env_name, raising=False)
    hierarchical.reset_hierarchical_pipeline()
    try:
        yield hierarchical
    finally:
        hierarchical.reset_hierarchical_pipeline()


def test_get_hierarchical_pipeline_resolves_cv_weights_dir(
    isolated_hierarchical_env, monkeypatch, tmp_path
):
    import classify_hierarchical

    weights_dir = tmp_path / "cv-weights"
    weights_dir.mkdir()
    for name in (
        "hair_type.onnx",
        "hair_segmentation.onnx",
        "person_segmentation_lraspp.onnx",
    ):
        (weights_dir / name).write_bytes(b"onnx")

    monkeypatch.setenv("CV_WEIGHTS_DIR", str(weights_dir))
    captured: dict[str, Path] = {}

    class FakePipeline:
        def __init__(self, **kwargs):
            captured.update(kwargs)

    monkeypatch.setattr(classify_hierarchical, "HierarchicalHairPipeline", FakePipeline)
    isolated_hierarchical_env.get_hierarchical_pipeline()

    assert captured == {
        "type_onnx": weights_dir / "hair_type.onnx",
        "seg_onnx": weights_dir / "hair_segmentation.onnx",
        "person_onnx": weights_dir / "person_segmentation_lraspp.onnx",
    }


def test_per_model_env_overrides_cv_weights_dir(
    isolated_hierarchical_env, monkeypatch, tmp_path
):
    import classify_hierarchical

    weights_dir = tmp_path / "cv-weights"
    weights_dir.mkdir()
    for name in (
        "hair_type.onnx",
        "hair_segmentation.onnx",
        "person_segmentation_lraspp.onnx",
    ):
        (weights_dir / name).write_bytes(b"base")

    override_dir = tmp_path / "overrides"
    override_dir.mkdir()
    type_override = override_dir / "custom_type.onnx"
    seg_override = override_dir / "custom_seg.onnx"
    person_override = override_dir / "custom_person.onnx"
    for path in (type_override, seg_override, person_override):
        path.write_bytes(b"override")

    monkeypatch.setenv("CV_WEIGHTS_DIR", str(weights_dir))
    monkeypatch.setenv("CV_TYPE_ONNX", str(type_override))
    monkeypatch.setenv("CV_SEG_ONNX", str(seg_override))
    monkeypatch.setenv("CV_PERSON_ONNX", str(person_override))
    captured: dict[str, Path] = {}

    class FakePipeline:
        def __init__(self, **kwargs):
            captured.update(kwargs)

    monkeypatch.setattr(classify_hierarchical, "HierarchicalHairPipeline", FakePipeline)
    isolated_hierarchical_env.get_hierarchical_pipeline()

    assert captured == {
        "type_onnx": type_override,
        "seg_onnx": seg_override,
        "person_onnx": person_override,
    }


def test_missing_cv_weights_dir_files_fall_back_cleanly(
    isolated_hierarchical_env, monkeypatch, tmp_path
):
    import classify_hierarchical

    empty_dir = tmp_path / "empty-weights"
    empty_dir.mkdir()
    monkeypatch.setenv("CV_WEIGHTS_DIR", str(empty_dir))

    fallback_file = tmp_path / "fallback.onnx"
    fallback_file.write_bytes(b"fallback")
    assert (
        isolated_hierarchical_env._resolve_onnx_path(
            None, ("CV_TYPE_ONNX",), "hair_type.onnx", fallback=fallback_file
        )
        == fallback_file
    )
    assert (
        isolated_hierarchical_env._resolve_onnx_path(
            None,
            ("CV_SEG_ONNX",),
            "hair_segmentation.onnx",
            fallback=tmp_path / "missing.onnx",
        )
        is None
    )

    monkeypatch.setattr(
        isolated_hierarchical_env,
        "CHAMPION_3CLASS_TYPE_ONNX",
        tmp_path / "missing_champion.onnx",
    )
    captured: dict[str, Path] = {"sentinel": tmp_path}

    class FakePipeline:
        def __init__(self, **kwargs):
            captured.clear()
            captured.update(kwargs)

    monkeypatch.setattr(classify_hierarchical, "HierarchicalHairPipeline", FakePipeline)
    isolated_hierarchical_env.get_hierarchical_pipeline()

    assert captured == {}
