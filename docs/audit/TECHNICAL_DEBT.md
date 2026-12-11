# Technical Debt Register — OopsieEats

Tanggal Audit: 2026-12-03  
Branch: `feat/ui-ux-refinement`

Dokumen ini merangkum seluruh *technical debt* yang ditemukan selama Phase I Audit beserta prioritas penanganannya.

| ID | Kategori | Lokasi / Symbol | Deskripsi Utang Teknis | Dampak | Prioritas | Rekomendasi |
|---|---|---|---|---|---|---|
| **TD-01** | Architecture | `main.dart`, `AuthRepository` | `AuthRepository` mengakses `FirebaseAuth.instance` & `FirebaseFirestore.instance` secara eager di constructor, padahal `Firebase.initializeApp()` di `main.dart` bersifat non-fatal (`try-catch`). | Crash saat startup jika Firebase gagal init. | **P0** | Ubah ke lazy getter dengan cek `Firebase.apps.isNotEmpty` (seperti `MealRepository`). |
| **TD-02** | AI / ML | `yolo_detector_io.dart` (`_runInferencePipeline`) | Direct stretch resize `640x640` tanpa letterbox padding untuk foto non-square. | Potensi penurunan akurasi & pergeseran bounding box. | **P1** | Verifikasi training pipeline `best.tflite`; terapkan letterbox + inverse scaling jika diperlukan. |
| **TD-03** | AI / ML | `yolo_detector_io.dart` (`_runInferencePipeline`) | Alokasi nested `List` `[1, 3, 640, 640]` & `[1, 33, 8400]` berulang + loop `getPixel` 409.600x per inferensi. | Beban GC & CPU tinggi di perangkat low/mid-end. | **P1** | Gunakan `Float32List` flat buffer dan evaluasi XNNPACK/GPU delegate. |
| **TD-04** | Architecture | `main.dart:312-316` (`onGenerateRoute`) | Unsafe cast `settings.arguments as int?` pada `AppRoutes.mealDetail`. | Runtime `TypeError` crash jika argumen bukan `int`. | **P1** | Ganti dengan `args is int ? args : 0`. |
| **TD-05** | Architecture | `error_handler.dart`, `auth_repository.dart` | Duplikasi logika sanitasi pesan error (`ApiException.friendlyMessage` vs `AuthRepository.sanitizeErrorMessage`). | Beban maintenance ganda & risiko inkonsistensi. | **P1** | Satukan ke satu utility terpusat di `core/error_handler.dart`. |
| **TD-06** | AI / Observability | `scan_flow_provider.dart:194-207` | Generic `catch (_)` menelan detail error TFLite/Isolate tanpa logging. | Sulit mendiagnosis kegagalan AI di perangkat user. | **P1** | Tambahkan structured logging sebelum menampilkan pesan error ke UI. |
| **TD-07** | UI / Design System | `theme.dart` (`AppTheme.darkTheme`) | `darkTheme` tidak mendefinisikan theme tombol, input, dialog, dan bottom sheet. | Mode gelap kehilangan identitas Neo-Brutalist. | **P1** | Lengkapi `darkTheme` setara dengan `lightTheme`. |
| **TD-08** | UI / Design System | `features/`, `neo_tokens.dart` | 305 kemunculan `fontSize:` inline; belum ada `NeoTypography` terpusat. | Sulit menjaga konsistensi skala tipografi. | **P1** | Buat `NeoTypography` dan migrasikan secara bertahap. |
| **TD-09** | Observability | `main.dart:54-64` | Global error handler hanya `debugPrint` di debug mode; kosong di release mode. | Crash produksi tidak terpantau. | **P2** | Integrasikan `FirebaseCrashlytics` untuk release build. |
| **TD-10** | UI / UX | `article_list_screen.dart`, `scanner_screen.dart`, dll. | 5 lokasi masih memakai `CircularProgressIndicator` langsung alih-alih `LoadingIndicator`. | Loading state antar fitur tidak seragam. | **P2** | Gunakan `LoadingIndicator` untuk full-page/section loading. |
| **TD-11** | UI / Accessibility | `features/` | Hanya 11 widget `Semantics(` di seluruh `lib/`. | Pengalaman screen reader belum optimal. | **P2** | Tambahkan `Semantics` pada kartu interaktif dan indikator nutrisi. |
| **TD-12** | AI / ML | `food_repository.dart`, `yolo_detector_io.dart` | Lazy loading model 9.4 MB tanpa pre-warming & `confidenceThreshold = 0.15` terlalu rendah. | Scan pertama lambat & potensi false positive. | **P2** | Pre-warm model setelah startup & evaluasi threshold `0.25–0.35`. |
| **TD-13** | UI / Design System | `neo_tokens.dart`, `onboarding_tokens.dart`, `theme.dart` | Duplikasi alias warna, komentar border/shadow tidak sinkron (`2.5px` vs `2.0px`), hardcoded `Colors.*` di badge/dialog. | Kebingungan developer saat memilih token. | **P3** | Sinkronkan komentar, deprecate alias lama, pindahkan ke `NeoTokens`. |
| **TD-14** | Testing | `frontend/test/` | 43 file test berada flat di root `test/`. | Kurang terorganisir untuk eksekusi CI terpisah. | **P3** | Kelompokkan ke `unit/`, `widget/`, `contract/` secara bertahap. |
