# P0 & P1 Engineering Implementation Report — OopsieEats

Tanggal: 2026-12-03  
Branch: `feat/ui-ux-refinement`

---

## 1. Executive Summary
Seluruh pekerjaan prioritas **P0 (Critical Stability)** dan **P1 (AI Inference Optimization, Design System Foundation, & AI Agent Foundation)** pada proyek OopsieEats telah diimplementasikan dan diverifikasi secara menyeluruh di branch `feat/ui-ux-refinement`.

Hasil verifikasi akhir:
- `flutter analyze`: **0 issues**
- `flutter test`: **337 / 337 tests passed** (321 test existing tanpa regresi + 16 test baru P0/P1)
- Performa inferensi YOLO (`scanner_benchmark_test.dart`): turun dari **~4 detik** menjadi **~1 detik** untuk 4 inferensi beruntun (~3–4x lebih cepat).

---

## 2. Issues Resolved
1. **P0 — Eager Firebase Access Crash Risk**: `AuthRepository` dan `ProfileRepository` kini menggunakan lazy getter dengan pengecekan `Firebase.apps.isNotEmpty`, `isFirebaseReady`, dan melempar `ApiException(code: 'SERVICE_UNAVAILABLE', statusCode: 503)` bila Firebase belum terinisialisasi.
2. **P0 — Error Sanitization Duplication & Unsafe Route Cast**: Sanitasi pesan error disatukan di `ApiException.sanitizeMessage`, dan `AppRoutes.mealDetail` di `main.dart` kini menggunakan safe type check (`args is int ? args : 0`).
3. **P1 — YOLO Aspect-Ratio Distortion & Memory Allocation**: Ditambahkan `YoloLetterboxTransform` (padding `114/255` + inverse bounding box mapping) dan penggantian nested `List` `[1, 3, 640, 640]` / `[1, 33, 8400]` dengan flat `Float32List` (`ByteBuffer`).
4. **P1 — AI Error Observability**: `ScanFlowProvider.pickAndScanImage` kini mengklasifikasikan `FormatException`, `StateError`, `PlatformException`, dan `ApiException` dengan diagnostic logging tanpa menampilkan stack trace ke pengguna.
5. **P1 — Design System Foundation**: Penambahan `NeoTypography` (selaras dengan official `typeScale` proyek, display `34px`) dan penyelesaian penuh `AppTheme.darkTheme` dengan paritas komponen Neo-Brutalist.
6. **P1 — AI Agent Foundation**: Pembuatan kontrak strongly-typed, `ToolRegistry`, 3 tool deterministik nyata (`FoodRecognitionTool`, `TKPIQueryTool`, `NutritionLookupTool`), dan `AgentOrchestrator` offline-first.

---

## 3. Files Changed
### Modified
- `frontend/lib/core/error_handler.dart`
- `frontend/lib/data/repositories/auth_repository.dart`
- `frontend/lib/data/repositories/profile_repository.dart`
- `frontend/lib/main.dart`
- `frontend/lib/core/ml/yolo_detector_io.dart`
- `frontend/lib/features/scanner/providers/scan_flow_provider.dart`
- `frontend/lib/core/neo_tokens.dart`
- `frontend/lib/core/theme.dart`

### Added
- `frontend/lib/core/ai/agent_contracts.dart`
- `frontend/lib/core/ai/agent_tool.dart`
- `frontend/lib/core/ai/tools/deterministic_tools.dart`
- `frontend/lib/core/ai/agent_orchestrator.dart`
- `frontend/test/p0_stability_and_error_test.dart`
- `frontend/test/yolo_letterbox_test.dart`
- `frontend/test/p1_design_system_theme_test.dart`
- `frontend/test/p1_ai_agent_foundation_test.dart`

---

## 4. Architecture Changes
- Konsistensi lazy Firebase initialization di seluruh 6 repository (`Auth`, `Profile`, `Meal`, `Dashboard`, `Food`, `Article`).
- Integrasi Firebase Auth JWT dengan Supabase Storage RLS tetap utuh tanpa perubahan breaking.
- Penambahan layer `core/ai/` untuk memisahkan orkestrasi AI Agent dari UI dan detail implementasi model.

---

## 5. AI Inference Improvements
- **Preprocessing**: `YoloLetterboxTransform` menjaga aspect ratio gambar kamera (4:3, 16:9, portrait) dengan padding standar YOLO (`114/255`) dan memetakan koordinat bounding box kembali ke dimensi gambar asli secara presisi.
- **Memory & Allocation**: Menghilangkan >1.900 alokasi objek `List` Dart per inferensi dengan flat `Float32List` `ByteBuffer` langsung ke `interpreter.run(inputBuffer.buffer, outputBuffer.buffer)`.
- **Kompatibilitas 29 Kelas**: 100% terjaga dan terverifikasi oleh `food_taxonomy_contract_test.dart`.

---

## 6. Design System Improvements
- `NeoTypography` menyediakan skala semantik (`display: 34`, `headline: 24`, `title: 18`, `titleSmall: 16`, `body: 14`, `label: 13`, `caption: 12`) serta `lightTextTheme` dan `darkTextTheme`.
- `AppTheme.darkTheme` kini memiliki paritas lengkap dengan `lightTheme` (`elevatedButtonTheme`, `outlinedButtonTheme`, `inputDecorationTheme`, `dialogTheme`, `bottomSheetTheme`, `popupMenuTheme`, `dividerTheme`, `iconTheme`, `textTheme`) dengan tetap menjaga aturan 0% pink, 0% emoji icon, dan 100% `AppIcons`.

---

## 7. AI Agent Foundation
- Kontrak domain strongly-typed (`AgentIntent`, `AgentExecutionStatus`, `ToolPermission`, `AgentError`, `ToolInput`, `ToolResult`, `AgentTask`, `AgentRequest`, `AgentResponse`).
- 3 tool deterministik nyata (`FoodRecognitionTool`, `TKPIQueryTool`, `NutritionLookupTool`) yang berjalan 100% lokal/offline.
- `AgentOrchestrator` + `DeterministicIntentRouter` mengeksekusi fast-path tanpa memerlukan internet maupun API key cloud.

---

## 8. Test Results
| Test Suite | Hasil |
|---|---|
| `flutter analyze` | **0 issues** |
| `p0_stability_and_error_test.dart` | **4 / 4 passed** |
| `yolo_letterbox_test.dart` | **4 / 4 passed** |
| `p1_design_system_theme_test.dart` | **3 / 3 passed** |
| `p1_ai_agent_foundation_test.dart` | **5 / 5 passed** |
| `design_system_standards_test.dart` | **7 / 7 passed** |
| `food_taxonomy_contract_test.dart` | **3 / 3 passed** |
| `scanner_benchmark_test.dart` | **2 / 2 passed** |
| Full `flutter test` regression | **337 / 337 passed** |

---

## 9. Performance Benchmarks (Before vs After)
Pengukuran menggunakan `flutter test test/scanner_benchmark_test.dart` (4 kali inferensi TFLite `best.tflite` pada isolate):

| Metrik | Before (Nested `List` + Stretch) | After (Flat `Float32List` + Letterbox) | Perubahan |
|---|---|---|---|
| Total durasi benchmark (4 inferensi) | **~4 detik** | **~1 detik** | **~3–4x lebih cepat** |
| Alokasi Dart `List` per inferensi | >1.950 objek nested `List` | **2 flat `Float32List`** | **>99% reduksi alokasi objek** |

---

## 10. Known Limitations
- Migrasi 305 inline `fontSize:` di `features/` ke `NeoTypography` belum dilakukan secara massal (disengaja sesuai prinsip migrasi bertahap P2 agar tidak merusak layout existing).
- `MealRecommendationTool`, `FoodHistoryTool`, dan `OptionalCloudLLMProvider` belum diaktifkan pada tahap P1.

---

## 11. Remaining Technical Debt (P2 & P3)
- **P2**: Migrasi bertahap `LoadingIndicator` di 5 lokasi `CircularProgressIndicator` dan penambahan `Semantics` di fitur `scanner`, `meals`, `article`, `profile`.
- **P2**: Integrasi `AgentOrchestrator` langsung ke `ScanFlowProvider` dan pre-warming `YoloDetector.initialize()` pasca-startup.
- **P3**: Integrasi `FirebaseCrashlytics` pada global error handler release mode (`main.dart`) dan reorganisasi folder `frontend/test/`.

---

## 12. Recommended Next Steps
1. Lakukan review diff perubahan P0 & P1 pada `feat/ui-ux-refinement` dan commit secara bertahap per scope sebelum push.
2. Lanjutkan ke **P2 (UI/UX Refinement & Agent Integration)** untuk menyeragamkan `LoadingIndicator`, memperluas `Semantics`, dan menghubungkan `ScanFlowProvider` ke `AgentOrchestrator`.
