"""Ordered CV module loader for `apps/api/cv/`.

Allows Python scripts and tests to live inside pipeline-ordered folders
(`00_kurasi_dan_pose/`, `01_klasifikasi/`, `02_segmentasi/`,
`03_geometri_satuan_kepala/`, `04_pipeline/`) with numeric-prefixed filenames
while preserving standard module names for imports and `unittest.mock.patch`.
"""

from __future__ import annotations

import importlib.abc
import importlib.machinery
import importlib.util
import sys
from pathlib import Path
from types import ModuleType

CV_ROOT = Path(__file__).resolve().parent
REPO_ROOT = CV_ROOT.parents[2]

MODULE_PATHS: dict[str, str] = {
    # 00_kurasi_dan_pose
    "pose_feasibility": "00_kurasi_dan_pose/01_pose_feasibility.py",
    "curate_dataset": "00_kurasi_dan_pose/02_curate_dataset.py",
    "audit_split_leakage": "00_kurasi_dan_pose/03_audit_split_leakage.py",
    "build_curated_split": "00_kurasi_dan_pose/04_build_curated_split.py",
    "prepare_supplemental_retrain": "00_kurasi_dan_pose/05_prepare_supplemental_retrain.py",
    # 01_klasifikasi
    "hair_type_model": "01_klasifikasi/01_hair_type_model.py",
    "train_hair_type": "01_klasifikasi/02_train_hair_type.py",
    "train_three_class_experiment": "01_klasifikasi/03_train_three_class_experiment.py",
    # 02_segmentasi
    "extract_figaro_masks": "02_segmentasi/01_extract_figaro_masks.py",
    "unet_model": "02_segmentasi/02_unet_model.py",
    "train_segmentation": "02_segmentasi/03_train_segmentation.py",
    "segment_infer": "02_segmentasi/04_segment_infer.py",
    "person_segment_infer": "02_segmentasi/05_person_segment_infer.py",
    "threshold_binary": "02_segmentasi/06_threshold_binary.py",
    # 03_geometri_satuan_kepala
    "detect_tied_hair": "03_geometri_satuan_kepala/01_detect_tied_hair.py",
    "extract_mask_features": "03_geometri_satuan_kepala/02_extract_mask_features.py",
    "measure_length": "03_geometri_satuan_kepala/03_measure_length.py",
    "measure_volume": "03_geometri_satuan_kepala/04_measure_volume.py",
    # 04_pipeline
    "classify_hierarchical": "04_pipeline/01_classify_hierarchical.py",
}


class _CvModuleFinder(importlib.abc.MetaPathFinder):
    """Resolve logical CV module names to their numbered script paths."""

    def find_spec(
        self,
        fullname: str,
        path: object = None,
        target: ModuleType | None = None,
    ) -> importlib.machinery.ModuleSpec | None:
        rel = MODULE_PATHS.get(fullname)
        if rel is None:
            return None
        file_path = CV_ROOT / rel
        if not file_path.is_file():
            return None
        return importlib.util.spec_from_file_location(fullname, file_path)


_FINDER = _CvModuleFinder()


def install_import_hook() -> None:
    """Register the numbered CV module finder once in `sys.meta_path`."""
    if str(CV_ROOT) not in sys.path:
        sys.path.insert(0, str(CV_ROOT))
    if not any(isinstance(finder, _CvModuleFinder) for finder in sys.meta_path):
        sys.meta_path.insert(0, _FINDER)


def load_module(name: str) -> ModuleType:
    """Import or retrieve a cached CV module by its logical name."""
    install_import_hook()
    return importlib.import_module(name)
