# AI Model Provider Strategy — OopsieEats

Tanggal: 2026-12-03  
Branch: `feat/ui-ux-refinement`

## 1. Strategi Hybrid (Local-First + Optional Cloud)
OopsieEats memisahkan *interface* model dari implementasi konkret agar aplikasi tidak terkunci pada satu runtime atau vendor.

| Kemampuan | Primary (Default / Offline) | Secondary (Optional / Online) |
|---|---|---|
| **Food Recognition (29 Kelas)** | `TfliteYoloProvider` (`best.tflite`, 9.4 MB, on-device) | Tidak perlu cloud (tetap lokal demi latency & privasi) |
| **Nutrition & TKPI Lookup** | `LocalTkpiProvider` (`seed_foods.json` + Firestore cache) | Firestore live query (`foods` collection) |
| **Basic Recommendation** | `DeterministicRuleProvider` (berbasis sisa kalori & makro) | `CloudLlmProvider` (penjelasan natural & meal plan kompleks) |

---

## 2. Evaluasi Provider Abstraction

### A. On-Device Computer Vision (`VisionModelProvider`)
- **Implementasi Saat Ini**: `YoloDetector` (`tflite_flutter: ^0.12.1`) di background isolate.
- **Optimasi Prioritas**:
  1. Pre-warming interpreter setelah app startup.
  2. Flat `Float32List` buffer untuk menghilangkan alokasi nested `List` berulang.
  3. Verifikasi letterbox padding pada preprocessing.

### B. Local LLM vs Optional Cloud LLM (`TextReasoningProvider`)
- **Local LLM (On-Device)**: **TIDAK direkomendasikan** untuk fase ini. Model LLM mobile (1.5B–3B) memakan RAM 1.5–3 GB dan storage >1 GB, yang akan merusak performa perangkat mid/low-end dan membengkakkan ukuran APK/IPA.
- **Optional Cloud LLM**: Bersifat **opsional** (BYOK / server proxy di masa depan, non-aktif secara default). Jika tidak ada koneksi internet atau API key, `AgentOrchestrator` otomatis menggunakan `DeterministicRuleProvider`.
