"""Bridge between FastAPI and the Phase 4 Hierarchical CV Pipeline in apps/api/cv."""

from __future__ import annotations

import io
import logging
import os
import sys
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

# Locate CV runtime directory (explicit CV_DIR env > packaged cv_runtime > monorepo apps/api/cv)
AI_APP_DIR = Path(__file__).resolve().parents[2]  # apps/ai
REPO_ROOT = AI_APP_DIR.parent.parent  # workspace root


def _resolve_cv_dir() -> Path:
    explicit = os.getenv("CV_DIR", "").strip()
    if explicit:
        candidate = Path(explicit)
        if (candidate / "module_loader.py").is_file():
            return candidate
    packaged = AI_APP_DIR / "cv_runtime"
    if (packaged / "module_loader.py").is_file():
        return packaged
    return REPO_ROOT / "apps" / "api" / "cv"


CV_DIR = _resolve_cv_dir()
if str(CV_DIR) not in sys.path:
    sys.path.insert(0, str(CV_DIR))

from module_loader import install_import_hook  # noqa: E402

install_import_hook()

# Champion 3-class hair type model path (verified partner retrain)
_EXPERIMENTS_TYPE_ONNX = (
    CV_DIR
    / "experiments"
    / "partner-20261114-threeclass-corrected-seed42"
    / "weights"
    / "hair_type.onnx"
)
CHAMPION_3CLASS_TYPE_ONNX = (
    _EXPERIMENTS_TYPE_ONNX
    if _EXPERIMENTS_TYPE_ONNX.is_file()
    else CV_DIR / "weights" / "hair_type.onnx"
)

_pipeline = None


def _resolve_onnx_path(
    explicit: Path | None,
    env_names: tuple[str, ...],
    weights_filename: str,
    fallback: Path | None = None,
) -> Path | None:
    """Resolve an ONNX model path from explicit arg, env vars, CV_WEIGHTS_DIR, or fallback."""
    if explicit is not None:
        return Path(explicit)

    for env_name in env_names:
        raw = os.getenv(env_name, "").strip()
        if raw:
            candidate = Path(raw)
            if candidate.is_file():
                return candidate

    weights_dir = os.getenv("CV_WEIGHTS_DIR", "").strip()
    if weights_dir:
        candidate = Path(weights_dir) / weights_filename
        if candidate.is_file():
            return candidate

    if fallback is not None and fallback.is_file():
        return fallback

    return None


def reset_hierarchical_pipeline() -> None:
    """Reset cached pipeline instance (useful in tests and reloads)."""
    global _pipeline
    _pipeline = None


def get_hierarchical_pipeline(type_onnx: Path | None = None):
    """Return cached HierarchicalHairPipeline, resolving ONNX paths lazily."""
    global _pipeline
    if _pipeline is None:
        from classify_hierarchical import HierarchicalHairPipeline

        specs = (
            (
                "type_onnx",
                ("MODEL_TYPE_PATH", "CV_TYPE_ONNX"),
                "hair_type.onnx",
                CHAMPION_3CLASS_TYPE_ONNX,
            ),
            (
                "seg_onnx",
                ("MODEL_SEG_PATH", "CV_SEG_ONNX"),
                "hair_segmentation.onnx",
                None,
            ),
            (
                "person_onnx",
                ("MODEL_PERSON_PATH", "CV_PERSON_ONNX"),
                "person_segmentation_lraspp.onnx",
                None,
            ),
        )
        resolved: dict[str, Path] = {}
        for arg_name, env_names, filename, fallback in specs:
            explicit = type_onnx if arg_name == "type_onnx" else None
            path = _resolve_onnx_path(explicit, env_names, filename, fallback=fallback)
            if path is not None:
                resolved[arg_name] = path

        if resolved:
            logger.info(
                "Initializing HierarchicalHairPipeline with overrides=%s",
                {k: str(v) for k, v in resolved.items()},
            )
            _pipeline = HierarchicalHairPipeline(**resolved)
        else:
            logger.info(
                "Initializing HierarchicalHairPipeline with default ONNX models..."
            )
            _pipeline = HierarchicalHairPipeline()
    return _pipeline


def run_hierarchical_analysis(buffer: bytes) -> dict[str, Any]:
    """Run full Phase 4 hierarchical inference on image bytes."""
    from measure_length import measure_hair_length
    from PIL import Image

    from app.cv.hair_features import compute_hair_features
    from app.cv.overlay import render_analysis_preview
    from app.cv.preprocessing import preprocess

    # Preprocess for GLCM + HSV features
    _tensor, roi_rgb = preprocess(buffer)
    hair_features = compute_hair_features(roi_rgb)

    pipe = get_hierarchical_pipeline()
    with Image.open(io.BytesIO(buffer)) as im:
        raw_res, mask = pipe.predict_pil(im)
        source_copy = im.copy()

    type_res = raw_res["stage1_hair_type"]
    length_dict = raw_res["stage2_conditional_attributes"]["length"]
    volume_dict = raw_res["stage2_conditional_attributes"]["volume"]
    tied_res = raw_res["tied_hair_assessment"]
    seg_res = raw_res["stage2_segmentation"]

    # Hair length label, confidence, & geometry keypoints
    length_label = length_dict.get("predicted_class")
    length_conf = length_dict.get("confidence")
    head_units = length_dict.get("head_units")
    shoulder_ratio = length_dict.get("relative_shoulder_ratio")
    length_method = length_dict.get("method")
    keypoints = length_dict.get("keypoints")
    if not length_label:
        m_len = measure_hair_length(mask)
        length_label = m_len.get("predicted_class") or "menengah"
        length_conf = m_len.get("confidence") or 0.50
        if head_units is None:
            head_units = m_len.get("head_units")
        if shoulder_ratio is None:
            shoulder_ratio = m_len.get("relative_shoulder_ratio")
        if length_method is None:
            length_method = m_len.get("method")
        if keypoints is None:
            keypoints = m_len.get("keypoints")

    # Hair volume (if available)
    volume_label = volume_dict.get("volume_class")
    volume_conf = volume_dict.get("confidence")
    volume_res = (
        {"label": volume_label, "confidence": volume_conf} if volume_label else None
    )

    # Confidence status
    low_length = (length_conf or 0.0) < 0.60
    low_type = (type_res.get("confidence") or 0.0) < 0.60
    status = "low_confidence" if (low_length or low_type) else "ok"

    annotated_image: str | None = None
    try:
        annotated_image = render_analysis_preview(
            source_copy,
            mask,
            hair_type=type_res["predicted_class"],
            hair_type_confidence=type_res.get("confidence"),
            hair_length=length_label,
            hair_volume=volume_label,
            hair_color=hair_features.get("color"),
            hair_texture=hair_features.get("texture"),
            tied_style=tied_res.get("style"),
            tied=tied_res.get("tied"),
            head_units=head_units,
            shoulder_ratio=shoulder_ratio,
            hair_coverage=seg_res.get("hair_coverage"),
            keypoints=keypoints,
        )
    except Exception:
        logger.warning("Failed to render annotated preview image", exc_info=True)
        annotated_image = None
    finally:
        source_copy.close()

    return {
        "hairLength": {
            "label": length_label,
            "confidence": round(float(length_conf), 4),
        },
        "hairType": {
            "label": type_res["predicted_class"],
            "confidence": round(float(type_res["confidence"]), 4),
        },
        "hairVolume": volume_res,
        "tiedHair": {
            "tied": tied_res.get("tied"),
            "style": tied_res.get("style"),
            "confidence": tied_res.get("confidence"),
        },
        "hairFeatures": hair_features,
        "geometry": {
            "head_units": head_units,
            "relative_shoulder_ratio": shoulder_ratio,
            "method": length_method,
            "hair_coverage": seg_res.get("hair_coverage"),
            "probabilities": type_res.get("probabilities"),
            "keypoints": keypoints,
            "orig_size": seg_res.get("orig_size"),
        },
        "annotatedImage": annotated_image,
        "status": status,
        "latency_ms": raw_res.get("total_latency_ms"),
    }
