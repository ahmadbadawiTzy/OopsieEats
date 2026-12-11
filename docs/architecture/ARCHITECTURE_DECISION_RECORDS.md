# Architecture Decision Records (ADR) & Implementation Roadmap

Tanggal: 2026-12-03  
Branch: `feat/ui-ux-refinement`

---

## 1. Perbandingan Pendekatan Arsitektur AI (Phase III.E)

| Kriteria | Traditional Service | Rule-Based Agent | Full Tool-Calling LLM Agent | **Hybrid Deterministic + Optional LLM (Dipilih)** |
|---|---|---|---|---|
| **Latency** | Sangat rendah (<50ms) | Sangat rendah (<50ms) | Tinggi (800ms–3000ms) | **Rendah untuk core (<50ms), adaptif untuk Q&A** |
| **Memory & Battery** | Sangat hemat | Sangat hemat | Tinggi (network + JSON parsing) | **Hemat (core berjalan lokal)** |
| **Offline Capability** | 100% Offline | 100% Offline | 0% (butuh internet) | **100% Offline untuk fitur inti** |
| **Cost** | \$0 | \$0 | Tinggi (token LLM per request) | **\$0 untuk core; opsional untuk cloud** |
| **Reliability & Testing** | Tinggi (deterministik) | Tinggi (deterministik) | Sedang (non-deterministik) | **Tinggi (core teruji deterministik)** |

**Keputusan**: Memilih **Hybrid Deterministic + Optional Cloud LLM Orchestration** karena sesuai dengan kebutuhan mobile offline-first OopsieEats tanpa over-engineering.

---

## 2. Technology & Architecture Trade-Off Matrix (Phase IV)

| Keputusan | Performance | Complexity | Scalability | Reliability | Security | Cost | Offline |
|---|---|---|---|---|---|---|---|
| **Pertahankan `Provider` + `Navigator`** (tidak migrasi ke Riverpod/GoRouter) | Cepat, zero overhead | Rendah (tim sudah familiar) | Cukup untuk skala OopsieEats | Tinggi | Aman | \$0 | 100% |
| **Pertahankan Firebase Auth/Firestore + Supabase Storage** | Cepat | Sedang | Tinggi | Tinggi (RLS teruji) | Tinggi (JWT + RLS) | Free/Low | Firestore cache |
| **Optimasi `YoloDetector` (`Float32List` + Pre-warm)** | Turunkan latency & GC | Rendah | Mudah dirawat | Tinggi | 100% lokal | \$0 | 100% |
| **Centralized `NeoTypography` & `darkTheme` Parity** | Zero runtime cost | Rendah | Sangat tinggi | Tinggi | N/A | \$0 | 100% |

---

## 3. Implementation Roadmap (Phase V)

### P0 — Critical (Bug, Security, Stability)
- **P0-1: Fix Eager Firebase Access di `AuthRepository`**
  - *Objective*: Mencegah crash startup jika `Firebase.initializeApp()` gagal.
  - *Files*: `frontend/lib/data/repositories/auth_repository.dart`, `frontend/lib/main.dart`.
  - *Acceptance Criteria*: `AuthRepository` menggunakan lazy getter dengan cek `Firebase.apps.isNotEmpty`.
  - *Testing*: Unit test `AuthRepository` saat Firebase belum terinisialisasi.

### P1 — Foundation (Design System, AI Contracts, Error Handling)
- **P1-1: Lengkapi `AppTheme.darkTheme` & Buat `NeoTypography`**
  - *Files*: `frontend/lib/core/theme.dart`, `frontend/lib/core/neo_tokens.dart`.
  - *Acceptance Criteria*: `darkTheme` memiliki seluruh theme komponen setara `lightTheme`; `NeoTypography` tersedia.
- **P1-2: Satukan Error Sanitization & Safe Route Casting**
  - *Files*: `frontend/lib/core/error_handler.dart`, `frontend/lib/data/repositories/auth_repository.dart`, `frontend/lib/main.dart`.
  - *Acceptance Criteria*: Tidak ada duplikasi sanitasi; `onGenerateRoute` aman dari `TypeError`.
- **P1-3: Optimasi `YoloDetector` (Flat `Float32List` + Letterbox Check + Logging)**
  - *Files*: `frontend/lib/core/ml/yolo_detector_io.dart`, `frontend/lib/features/scanner/providers/scan_flow_provider.dart`.
  - *Acceptance Criteria*: 29 kelas tetap kompatibel (`food_taxonomy_contract_test.dart` pass); error inferensi tercatat.

### P2 — Refinement (UI/UX, Agent Orchestration)
- **P2-1: Seragamkan `LoadingIndicator` & Tambah `Semantics`**
  - *Files*: `scanner_screen.dart`, `article_list_screen.dart`, `article_detail_screen.dart`, `profile_screen.dart`, `onboarding_screen.dart`.
- **P2-2: Implementasi `AgentOrchestrator`, `ToolRegistry`, & `AIResponseLayer`**
  - *Files*: `frontend/lib/core/ai/` (baru).
  - *Acceptance Criteria*: `FoodRecognitionTool` dan `TKPIQueryTool` berjalan via `AgentOrchestrator` dengan unit test lengkap.

### P3 — Advanced (Observability, Optional Cloud AI)
- **P3-1: Integrasi `FirebaseCrashlytics` di Release Mode** (`main.dart`).
- **P3-2: Optional `CloudLlmProvider` untuk Q&A Nutrisi Lanjutan** (dengan fallback deterministik).
- **P3-3: Reorganisasi `frontend/test/`** ke subdirektori `unit/`, `widget/`, `contract/`.
