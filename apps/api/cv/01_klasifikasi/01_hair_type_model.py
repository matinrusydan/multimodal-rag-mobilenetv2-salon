"""Phase 4: Hair Type CNN Architecture & Model Builder.

Defines the Stage 1 Hair Type classifier using ImageNet pretrained backbones
(EfficientNetV2-S or MobileNetV2) adapted for 4 canonical hair type classes:
["lurus", "bergelombang", "keriting", "sangat-keriting"].
Includes model building, forward pass, and ONNX export helpers.
"""
from __future__ import annotations

import argparse
from pathlib import Path
from typing import Optional, Tuple

HAIR_TYPE_CLASSES = ["lurus", "bergelombang", "keriting", "sangat-keriting"]

DEFAULT_DATASETS_DIR = Path(__file__).resolve().parents[4] / "datasets"
DEFAULT_FIGARO_MASKS_DIR = DEFAULT_DATASETS_DIR / "01_figaro1k_manual" / "gt_masks"


def resolve_cohort_root(dataset_dir: Path, cohort: str) -> Path:
    """Resolve cohort image root across both flat legacy dataset/ and separated datasets/ layouts."""
    direct = dataset_dir / cohort
    if direct.is_dir():
        return direct
    mapping = {
        "figaro1k": dataset_dir / "01_figaro1k_manual" / "images",
        "new_dataset": dataset_dir / "02_new_dataset_backview" / "canonical",
        "partner": dataset_dir / "03_partner_tunnel_website" / "enrolled_20261114",
    }
    return mapping.get(cohort, direct)


def resolve_dataset_image(dataset_dir: Path, image_id: str) -> Path:
    """Resolve an image_id (relative cohort path or historical absolute path) against datasets/."""
    direct = dataset_dir / image_id
    if direct.is_file():
        return direct

    norm = str(image_id).replace("\\", "/")
    cohort_prefixes = [
        ("figaro1k/", ("01_figaro1k_manual", "images")),
        ("new_dataset/", ("02_new_dataset_backview", "canonical")),
        ("partner-20261114-seed42/dataset/partner/", ("03_partner_tunnel_website", "enrolled_20261114")),
        ("partner/", ("03_partner_tunnel_website", "enrolled_20261114")),
    ]
    for marker, target_parts in cohort_prefixes:
        if norm.startswith(marker):
            rel = norm[len(marker):]
            candidate = dataset_dir.joinpath(*target_parts, rel)
            if candidate.is_file():
                return candidate
        token = f"/{marker}"
        if token in norm:
            rel = norm.split(token, 1)[1]
            candidate = dataset_dir.joinpath(*target_parts, rel)
            if candidate.is_file():
                return candidate

    as_path = Path(image_id)
    if as_path.is_file():
        return as_path
    return direct


def build_hair_type_model(
    arch: str = "efficientnet_v2_s",
    pretrained: bool = True,
    num_classes: int = len(HAIR_TYPE_CLASSES),
    dropout: float = 0.3,
):
    """Build a PyTorch classifier for hair type.

    Supported architectures:
    - 'efficientnet_v2_s': Benchmark winner (21.5M params), high accuracy and stability.
    - 'mobilenet_v2': Lightweight alternative (3.5M params), fast CPU inference.
    """
    import torch
    import torch.nn as nn
    from torchvision import models
    if arch == "efficientnet_v2_s":
        weights = models.EfficientNet_V2_S_Weights.DEFAULT if pretrained else None
        model = models.efficientnet_v2_s(weights=weights)
        in_features = model.classifier[1].in_features
        model.classifier = nn.Sequential(
            nn.Dropout(p=dropout, inplace=True),
            nn.Linear(in_features, num_classes),
        )
    elif arch == "mobilenet_v2":
        weights = models.MobileNet_V2_Weights.DEFAULT if pretrained else None
        model = models.mobilenet_v2(weights=weights)
        in_features = model.last_channel
        model.classifier = nn.Sequential(
            nn.Dropout(p=dropout, inplace=True),
            nn.Linear(in_features, num_classes),
        )
    else:
        raise ValueError(f"Unsupported architecture: {arch}. Choose 'efficientnet_v2_s' or 'mobilenet_v2'.")

    return model


def export_hair_type_onnx(
    model: nn.Module,
    onnx_path: Path,
    img_size: int = 224,
    opset: int = 17,
) -> Path:
    """Export trained PyTorch model to ONNX with dynamic batch size."""
    import torch

    onnx_path = Path(onnx_path)
    onnx_path.parent.mkdir(parents=True, exist_ok=True)
    model_cpu = model.to("cpu").eval()
    dummy = torch.randn(1, 3, img_size, img_size, dtype=torch.float32)

    export_kwargs = {
        "export_params": True,
        "opset_version": opset,
        "do_constant_folding": True,
        "input_names": ["input"],
        "output_names": ["logits"],
        "dynamic_axes": {"input": {0: "batch_size"}, "logits": {0: "batch_size"}},
    }
    try:
        torch.onnx.export(model_cpu, dummy, str(onnx_path), dynamo=False, **export_kwargs)
    except TypeError:
        torch.onnx.export(model_cpu, dummy, str(onnx_path), **export_kwargs)

    return onnx_path
