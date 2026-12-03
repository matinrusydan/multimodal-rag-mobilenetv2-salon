# CV — Modul Computer Vision Aktif (`apps/api/cv/`)

Direktori pembuatan, pelatihan, evaluasi, dan inferensi model **Computer Vision** aktif berada di [`apps/api/cv/`](file:///c:/laragon/www/RAG-salon/apps/api/cv/), dimodularisasi ke dalam 5 sub-modul berurutan berdasarkan alur pengerjaan (dengan [`module_loader.py`](file:///c:/laragon/www/RAG-salon/apps/api/cv/module_loader.py) untuk resolver _import_ `importlib`). Seluruh eksperimen lama (`scripts/`, `hair_length/`, `hair_type/`, `viewpoint/`, `pipeline/`, `main.ipynb` termasuk eksperimen _golden ratio_) sudah diarsipkan di `../../archive_experiments/`.

## Modularisasi Pipeline (`apps/api/cv/`)

1. **`00_kurasi_dan_pose/` (Pra-pipeline & kurasi):**
   - `01_pose_feasibility.py`, `02_curate_dataset.py`, `03_audit_split_leakage.py`, `04_build_curated_split.py`, `05_prepare_supplemental_retrain.py`
2. **`01_klasifikasi/` (Stage 1 — Jenis Rambut, EfficientNetV2-S 3 kelas):**
   - `01_hair_type_model.py`, `02_train_hair_type.py`, `03_train_three_class_experiment.py` (bobot juara: `experiments/partner-20261114-threeclass-corrected-seed42/weights/hair_type.onnx`)
3. **`02_segmentasi/` (Stage 2 — Segmentasi Rambut MobileNetV2-UNet & Siluet MobileNetV3):**
   - `01_extract_figaro_masks.py`, `02_unet_model.py`, `03_train_segmentation.py`, `04_segment_infer.py`, `05_person_segment_infer.py`, `06_threshold_binary.py` (bobot di `weights/`)
4. **`03_geometri_satuan_kepala/` (Geometri _Pose-Free_ kanon `7,5–8` tinggi kepala):**
   - `01_detect_tied_hair.py`, `02_extract_mask_features.py`, `03_measure_length.py`, `04_measure_volume.py`
5. **`04_pipeline/` & `tests/`:**
   - `04_pipeline/01_classify_hierarchical.py` (orkestrator end-to-end)
   - `tests/test_00_01_...` hingga `tests/test_04_01_...` (`unittest discover -s apps/api/cv/tests -t apps/api/cv -p "test_*.py"`)

## Koneksi ke `apps/ai/` & `datasets/`

- **FastAPI (`apps/ai/app/cv/hierarchical.py`):** mengaktifkan `module_loader.install_import_hook()` lalu memanggil `classify_hierarchical` dan `measure_length` untuk `/ai/analyze` (dipanggil proxy Express `/api/analyze`).
- **`datasets/` (Akar Proyek):** 3 sumber data bersih terpisah (`01_figaro1k_manual/`, `02_new_dataset_backview/`, `03_partner_tunnel_website/`).
