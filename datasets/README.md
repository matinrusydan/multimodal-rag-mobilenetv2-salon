# Datasets Computer Vision — RAG-salon

Direktori ini memisahkan seluruh sumber dataset penelitian Computer Vision berdasarkan asal perolehan dan status kurasinya agar tidak bercampur dengan skrip eksperimen maupun kode *deployment*.

| Subdirektori | Asal Data & Peran | Jumlah Berkas | Keterangan Kurasi |
|---|---|---|---|
| `01_figaro1k_manual/` | **Figaro-1k** yang difilter manual (`images/` 4 kelas) + *ground-truth* segmentasi (`gt_masks/`) | `252` citra + `251` masker biner | `251` citra lolos ke manifest terkoreksi (`1` dikeluarkan saat deduplikasi); `251` masker (`177/37/37`) melatih `MobileNetV2-UNet` |
| `02_new_dataset_backview/canonical/` | **New Dataset** citra tampak belakang beresolusi minimal `>= 224 px` (`lurus`, `bergelombang`, `keriting`, `sangat keriting`) | `137` citra | `133` citra lolos ke manifest terkoreksi (`4` eksklusi Fase 1); salinan `*_backup_lowres` (`115` berkas, hanya `1/115 >= 224 px`) dipindahkan ke `archive_experiments/datasets_rejected/` |
| `03_partner_tunnel_website/` | **Dataset Mitra Website (*Tunnel*)** dari pengumpulan via antarmuka web rekan | `269` citra (`enrolled_20261114/`) + `230` impor awal (`raw_import_230/`) | `268` citra lolos ke manifest final (`partner-20261114-threeclass-corrected-seed42`) setelah audit kebocoran mengeluarkan `1` duplikat terhadap partisi uji + `1` kandidat duplikat latih lain (`654 -> 652` total) |

## Arsip Data yang Ditolak / Dieksklusi
- `archive_experiments/datasets_rejected/new_dataset_backup_lowres/` (`115` citra resolusi rendah dari `new_dataset`)
- `archive_experiments/datasets_rejected/partner_dataset_excluded/` (`1` berkas `lurus` + `exclusions.jsonl` hasil kurasi impor mitra)
