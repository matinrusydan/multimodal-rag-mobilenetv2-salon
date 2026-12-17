"""Stage minimal CV runtime modules and active ONNX weights into apps/ai/cv_runtime/."""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

AI_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_SRC = REPO_ROOT / "apps" / "api" / "cv"
DEFAULT_DST = AI_DIR / "cv_runtime"

CV_RUNTIME_FILES: tuple[str, ...] = (
    "module_loader.py",
    "01_klasifikasi/01_hair_type_model.py",
    "02_segmentasi/04_segment_infer.py",
    "02_segmentasi/05_person_segment_infer.py",
    "02_segmentasi/06_threshold_binary.py",
    "03_geometri_satuan_kepala/01_detect_tied_hair.py",
    "03_geometri_satuan_kepala/03_measure_length.py",
    "03_geometri_satuan_kepala/04_measure_volume.py",
    "04_pipeline/01_classify_hierarchical.py",
    "weights/hair_segmentation.onnx",
    "weights/person_segmentation_lraspp.onnx",
    "experiments/partner-20261114-threeclass-corrected-seed42/weights/hair_type.onnx",
)


def _needs_copy(src: Path, dst: Path) -> bool:
    if not dst.is_file():
        return True
    s_stat = src.stat()
    d_stat = dst.stat()
    return s_stat.st_size != d_stat.st_size or int(s_stat.st_mtime) != int(
        d_stat.st_mtime
    )


def sync_cv_runtime(
    src_dir: Path = DEFAULT_SRC,
    dst_dir: Path = DEFAULT_DST,
    *,
    check_only: bool = False,
) -> tuple[int, int, int]:
    """Copy minimal CV runtime files into dst_dir cleanly and idempotently.

    Returns `(copied_count, total_files, total_bytes)`.
    """
    copied = 0
    total_bytes = 0

    if not src_dir.is_dir():
        if dst_dir.is_dir() and all(
            (dst_dir / rel).is_file() for rel in CV_RUNTIME_FILES
        ):
            for rel in CV_RUNTIME_FILES:
                total_bytes += (dst_dir / rel).stat().st_size
            return 0, len(CV_RUNTIME_FILES), total_bytes
        raise FileNotFoundError(f"Sumber CV runtime tidak ditemukan: {src_dir}")

    for rel in CV_RUNTIME_FILES:
        src = src_dir / rel
        dst = dst_dir / rel
        if not src.is_file():
            raise FileNotFoundError(f"Berkas CV wajib tidak ditemukan: {src}")

        if check_only:
            if not dst.is_file():
                raise FileNotFoundError(
                    f"Target cv_runtime belum lengkap (jalankan sync_cv_runtime.py): {dst}"
                )
            total_bytes += dst.stat().st_size
            continue

        if _needs_copy(src, dst):
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            copied += 1
        total_bytes += dst.stat().st_size

    return copied, len(CV_RUNTIME_FILES), total_bytes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Stage minimal CV inference modules and 3 ONNX models into apps/ai/cv_runtime/."
    )
    parser.add_argument(
        "--src",
        type=Path,
        default=DEFAULT_SRC,
        help="Source CV directory (default: apps/api/cv)",
    )
    parser.add_argument(
        "--dst",
        type=Path,
        default=DEFAULT_DST,
        help="Destination runtime directory (default: apps/ai/cv_runtime)",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify staged files exist without copying.",
    )
    args = parser.parse_args(argv)

    try:
        copied, total_files, total_bytes = sync_cv_runtime(
            args.src,
            args.dst,
            check_only=args.check,
        )
    except FileNotFoundError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    mb = total_bytes / (1024 * 1024)
    if args.check:
        print(
            f"CV runtime OK: {total_files} berkas tersedia ({mb:.2f} MB) di {args.dst}"
        )
    else:
        print(
            f"CV runtime staged: {total_files} berkas ({copied} disalin, total {mb:.2f} MB) -> {args.dst}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
