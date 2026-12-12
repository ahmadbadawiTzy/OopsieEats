# OopsieEats Flutter — Final Clean Architecture Migration Report

**Branch Migrasi:** `refactor/clean-architecture` (bercabang dari `feat/ui-ux-refinement` @ `23d5915`, belum di-merge ke `main`/production)  
**Tanggal Selesai:** 12 Desember 2026  
**Status Keseluruhan:** `COMPLETED & VERIFIED`

---

## 1. Existing Architecture Assessment (Pre-Migration)
Audit pra-migrasi terdokumentasi lengkap pada `docs/architecture/CLEAN_ARCHITECTURE_AUDIT_REPORT.md`:
- Tidak terdapat Domain Layer nyata; 6 data models (`lib/data/models/*`) digunakan langsung oleh UI, Provider, dan Core.
- Presentation Layer melakukan akses langsung ke backend & repository (`ScanFlowProvider` mengimpor `firebase_auth` & `SupabaseStorageService`; `DashboardScreen`, `ArticleListScreen`, `ArticleDetailScreen`, `MealDetailScreen`, `ScannerScreen`, `DetectionConfirmationScreen`, `FoodSearchModal`, `ProfileScreen`, `SplashScreen`, `OnboardingScreen`, dan `NeoImageThumbnail` langsung membaca concrete repositories/services).
- Reverse dependency violations (`core/nutrition_calculator.dart` → `data/models/profile.dart`; `core/ai/tools/deterministic_tools.dart` → `data/repositories/food_repository.dart`; `data/models/article.dart` → `features/article/utils/editorial_content_parser.dart`; providers → `shared/neo/neo_calendar.dart`).
- God Repositories (`AuthRepository` 1.039 LOC mencampur autentikasi & account deletion; `ProfileRepository` 623 LOC) dan manual wiring 370 baris di `main.dart`.
- Error handling masih menggunakan single `ApiException` tanpa pemisahan Data Exceptions vs Domain Failures.

---

## 2. Target Architecture
Arsitektur penuh berbasis **Full Clean Architecture + Feature-First Modular Structure + Dependency Inversion + Use Case Pattern**:
- **Presentation Layer**: Pages, Widgets, dan `ChangeNotifier` Providers (tetap mempertahankan `provider ^6.1.2` sesuai eksisting) yang hanya berkomunikasi dengan Domain Entities & UseCases.
- **Domain Layer**: 100% Pure Dart — Entities immutable, Value Objects (`BiodataValidator`), Domain Services (`NutritionCalculator`, `EditorialContentParser`), Repository Contracts (`abstract interface class I*Repository`), dan Use Cases dengan `Result<T>` & `Failure`.
- **Data Layer**: DTO Models (`*Model` dengan `fromJson`/`toJson`/`toEntity()`/`fromEntity()`), Remote & Local DataSources, serta Repository Implementations (`*RepositoryImpl`) + `ErrorMapper`.
- **Infrastructure Layer**: Isolasi penuh Firebase (`FirebaseService`), Supabase (`SupabaseStorageService` implements `MediaStorageGateway` & `MediaUrlResolver`, `SupabaseClientRegistry`), Local Storage (`SecureSessionStorage` implements `SessionStorage`), dan On-Device AI/ML (`YoloDetector` 29 kelas + Hybrid `AgentOrchestrator`).
- **App Shell & Centralized DI**: `app/bootstrap.dart`, `app/app.dart`, `app/router/`, `app/di/`.

---

## 3. Final Project Structure (`frontend/lib/` — 159 File Dart)

```text
frontend/lib/
├── main.dart                              # Thin entrypoint (7 LOC -> bootstrap())
├── firebase_options.dart                  # FlutterFire configuration
├── app/
│   ├── app.dart                           # OopsieEatsApp root MaterialApp
│   ├── bootstrap.dart                     # Global error boundaries, parallel SDK init, DI mount
│   ├── di/
│   │   ├── core_module.dart               # Infrastructure & gateway assembly
│   │   └── injection_container.dart       # AppDependencies centralized DI + lifecycle hooks
│   └── router/
│       ├── app_routes.dart                # Canonical route constants (dead routes removed)
│       └── app_router.dart                # Centralized router + mandatory biodata guard
├── core/
│   ├── ai/                                # Pure-Dart AI tool contracts (agent_contracts, agent_tool)
│   ├── config/                            # AppConfig, SupabaseConfig, CreatorConfig
│   ├── errors/                            # exceptions.dart, error_mapper.dart
│   ├── failures/                          # failure.dart (sealed Failure hierarchy)
│   ├── logging/                           # app_logger.dart (PII/key redaction)
│   ├── result/                            # result.dart (sealed Result<T>: Success / Err)
│   ├── storage/                           # session_storage.dart, media_storage_gateway.dart
│   └── utils/                             # date_utils.dart, image_format_validator.dart
├── infrastructure/
│   ├── ai/                                # YoloDetector (29 kelas utuh) + agent orchestrator/tools
│   ├── firebase/                          # firebase_service.dart
│   ├── local/                             # secure_session_storage.dart
│   └── supabase/                          # supabase_client_registry.dart, supabase_storage_service.dart
├── shared/
│   ├── design_system/                     # tokens/, icons/, themes/, components/ barrels
│   ├── neo/                               # Neo-Brutalism components (NeoCalendar, NeoButton, dll.)
│   └── widgets/                           # ErrorView, LoadingIndicator, NeoImageThumbnail (via MediaUrlResolver)
└── features/
    ├── account_deletion/                  # domain/ + data/ + presentation/
    ├── articles/                          # domain/ + data/ + presentation/ (incl. ArticleProvider)
    ├── authentication/                    # domain/ + data/ + presentation/
    ├── biodata/                           # domain/ + data/ + presentation/
    ├── dashboard/                         # domain/ + data/ + presentation/
    ├── food_scanning/                     # domain/ + data/ + presentation/
    ├── meal_history/                      # domain/ + data/ + presentation/
    ├── nutrition/                         # domain/ + data/
    ├── onboarding/                        # presentation/
    ├── profile/                           # domain/ + data/ + presentation/
    ├── settings/                          # presentation/
    └── splash/                            # presentation/
```

---

## 4. Architecture Decisions
1. **Pure-Dart `Result<T>` (`sealed class`) tanpa dependensi eksternal baru**: Memanfaatkan Dart 3 pattern matching (`Success<T>` / `Err<T>`) sehingga nol penambahan package bloat di `pubspec.yaml`.
2. **Mempertahankan `provider ^6.1.2`**: State management eksisting sudah stabil dan teruji di 51 file test; migrasi berfokus pada pemisahan layer dan Dependency Inversion tanpa risiko rewrite UI/state management.
3. **Pemisahan `AccountDeletion` dari `Authentication`**: Memecah God Class `AuthRepository` (1.039 LOC) menjadi `AuthRepositoryImpl` (auth & session lifecycle) dan `AccountDeletionRepositoryImpl` (`IAccountDeletionRepository` + `DeleteAccountUseCase`).
4. **Pemindahan upload + rollback foto makanan keluar dari `ScanFlowProvider`**: Upload foto makanan dan rollback atomik saat gagal simpan Firestore kini sepenuhnya berada di `MealRepositoryImpl` & `SubmitScannedMealUseCase`, menghapus 100% ketergantungan Firebase & Supabase dari `ScanFlowProvider`.
5. **Pengenalan `ArticleProvider` & perluasan `DashboardProvider`**: Memutus seluruh akses langsung `ArticleRepository` & `MealRepository` di `ArticleListScreen`, `ArticleDetailScreen`, `DashboardScreen`, dan `MealDetailScreen`.
6. **Preservasi 29 Kelas YOLO & Design System Neo-Brutalism**: `YoloDetector` (29 kelas), `classes.txt`, `seed_foods.json`, `AppIcons` (`lib/core/app_icons.dart`), `NeoTokens`, dan `NeoCalendar` dijaga 100% utuh dan diverifikasi lewat contract & standard tests.
7. **Automated Architecture Enforcement**: Penambahan `test/architecture_boundary_test.dart` untuk menjaga arah dependency & 0 siklus secara permanen pada CI/test suite.

---

## 5. Dependency Flow

```mermaid
flowchart LR
    subgraph Presentation["Presentation Layer (Flutter + Provider)"]
        Pages["Pages & Widgets"]
        Providers["ChangeNotifier Providers"]
    end

    subgraph Domain["Domain Layer (100% Pure Dart)"]
        UseCases["Use Cases"]
        Entities["Domain Entities & Value Objects"]
        RepoContracts["Repository Contracts (I*Repository)"]
    end

    subgraph Data["Data Layer"]
        RepoImpls["Repository Implementations"]
        Models["Data Models / DTO Mappers"]
        DataSources["Remote & Local DataSources"]
    end

    subgraph Infrastructure["Infrastructure Layer"]
        Firebase["FirebaseService (Auth + Firestore)"]
        Supabase["SupabaseStorageService (MediaStorageGateway)"]
        Local["SecureSessionStorage (SessionStorage)"]
        AI["YoloDetector 29-Class TFLite + Agent"]
    end

    subgraph Core["Core Layer (Pure Dart)"]
        CoreTypes["Result, Failure, ErrorMapper, Utils, Contracts"]
    end

    Pages --> Providers
    Providers --> UseCases
    Providers --> Entities
    UseCases --> RepoContracts
    UseCases --> Entities
    RepoImpls -. implements .-> RepoContracts
    RepoImpls --> Models
    RepoImpls --> DataSources
    Models --> Entities
    DataSources --> Firebase
    DataSources --> Supabase
    DataSources --> Local
    DataSources --> AI
    Domain --> Core
    Data --> Core
    Infrastructure --> Core
```

---

## 6. Features Migrated & Verification Status

| Feature / Modul | Status | Layer Lengkap | Catatan |
| :--- | :--- | :--- | :--- |
| **Core (Result, Failures, Errors, Utils, Gateways)** | `COMPLETED & VERIFIED` | Core Pure Dart | 100% bebas Flutter/Firebase/Supabase |
| **Infrastructure (Firebase, Supabase, Local, AI 29-Class)** | `COMPLETED & VERIFIED` | Infrastructure | 29 kelas YOLO identik & lulus contract test |
| **App Shell, Router & Centralized DI (`app/di/`)** | `COMPLETED & VERIFIED` | App Composition | `main.dart` tipis (7 baris), lifecycle & cache reset terpusat |
| **Nutrition** | `COMPLETED & VERIFIED` | Domain + Data | `DailyTarget`, `MealNutritionTotals`, `NutritionCalculator`, UseCases |
| **Biodata** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | `UserProfile`, `BiodataValidator` (single source), `UnifiedBiodataForm`, `BiodataScreen` |
| **Authentication** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | `IAuthRepository`, 8 UseCases, Remote/Local DS, `AuthProvider`, Auth Pages |
| **Account Deletion** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | Dipisah penuh ke `IAccountDeletionRepository`, `DeleteAccountUseCase`, `DeleteAccountScreen` |
| **Profile & Settings** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | `IProfileRepository`, 5 UseCases (validasi magic bytes di Domain), `ProfileScreen`, `AboutScreen`, `AccountSettingsScreen` |
| **Dashboard** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | `IDashboardRepository`, `GetDailyDashboardUseCase`, `DashboardProvider`, `DashboardScreen` |
| **Food Scanning** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | `IFoodRepository`, 4 UseCases (`SubmitScannedMealUseCase`), 3 DataSources, `ScanFlowProvider` bebas Firebase/Supabase |
| **Meal History** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | `IMealRepository`, 4 UseCases, `MealFirestoreDataSource`, `MealRepositoryImpl` (upload+rollback), `MealHistoryProvider`, Pages |
| **Articles (Edukasi)** | `COMPLETED & VERIFIED` | Domain + Data + Presentation | `IArticleRepository`, 5 UseCases, `EditorialContentParser` di Domain, `ArticleProvider` baru, Pages |
| **Onboarding & Splash** | `COMPLETED & VERIFIED` | Presentation → Auth UseCases | ZERO `ApiClient` di UI |
| **Shared Design System & `NeoImageThumbnail`** | `COMPLETED & VERIFIED` | Shared → Core Abstractions | Memakai `MediaUrlResolver`, ZERO `SupabaseStorageService` di `shared/` |
| **Live Device / E2E Integration Test (`integration_test/`)** | `NOT MIGRATED` (tidak ada folder `integration_test/` eksisting di repo) | N/A | Diuji lewat widget/E2E mock test suite + build APK rilis |

---

## 7. Backend Integration Changes
- **Tidak ada perubahan backend provider atau production security rules** (sesuai Phase 7 & Phase 13).
- Pembagian tanggung jawab Firebase (Auth + Firestore) dan Supabase (Storage + Edge Function `user-account-service`) dipertahankan 100%, namun kini terisolasi di belakang `FirebaseService` dan `MediaStorageGateway` / `MediaUrlResolver`.

---

## 8. Dependency Injection
- `lib/app/di/core_module.dart`: Merangkai `FirebaseService`, `SecureSessionStorage`, `SupabaseClientRegistry`, `SupabaseStorageService`, dan `YoloDetector`.
- `lib/app/di/injection_container.dart` (`AppDependencies`): Merangkai DataSources → Repositories (melalui interface `I*Repository`) → Domain UseCases → Presentation Providers → Cross-feature lifecycle hooks (`onLogout`, `onProfileUpdated`, `onUnauthorized`), serta menyediakan `toProviders()` dan `dispose()`.
- Widget tree hanya menerima abstraksi (`SessionStorage`, `MediaUrlResolver`, `AgentOrchestrator`, dan 6 Presentation Providers) — **tidak ada concrete Repository/DataSource yang terekspos ke UI**.

---

## 9. Error Handling
- **Data Layer Exceptions** (`core/errors/exceptions.dart`): `ApiException`, `AuthException`, `StorageException`, `NetworkException`, `ValidationException`, `NotFoundException`, `MlException`.
- **Domain Layer Failures** (`core/failures/failure.dart`): `sealed class Failure` (`AuthFailure`, `NetworkFailure`, `ServerFailure`, `StorageFailure`, `ValidationFailure`, `NotFoundFailure`, `MlFailure`) dipasangkan dengan `Result<T>`.
- **Centralized Mapper** (`core/errors/error_mapper.dart`): `ErrorMapper.mapException` & `ErrorMapper.sanitizeMessage` menjamin tidak ada raw stack trace, query Firestore/SQL, API key, URL internal, atau raw Firebase code yang bocor ke pengguna.
- **Safe Logging** (`core/logging/app_logger.dart`): Redaksi otomatis kredensial dan masking UID.

---

## 10. Testing Results
- **Static Analysis (`flutter analyze --no-pub`)**: **0 error, 0 warning** di seluruh `lib/` dan `test/` (hanya 132 `info` bawaan Flutter SDK v3.47 untuk `package:flutter/material.dart`).
- **Full Automated Test Suite (`flutter test --no-pub`)**: **391 / 391 test lulus (100%, exit code 0)** pada seluruh 53 file test (naik dari baseline 374 test):
  - `test/architecture_boundary_test.dart`: **6 / 6 lulus** (Domain purity, Presentation isolation, Data direction, Shared isolation, Core purity, 0 circular dependencies).
  - `test/clean_architecture_layers_test.dart`: **11 / 11 lulus** (Result/Failure/ErrorMapper, Domain UseCases, BiodataValidator, DI Container wiring).
  - `test/design_system_standards_test.dart`: **7 / 7 lulus** (single icon source, zero emoji, zero Cupertino, type & icon scale).
  - `test/food_taxonomy_contract_test.dart`: **3 / 3 lulus** (29 kelas YOLO, `classes.txt`, `seed_foods.json` 100% identik).
  - Seluruh 49 test suite fitur existing: **100% lulus** tanpa pengurangan test case atau pelemahan assertion.

---

## 11. Build Results
- Perintah: `flutter build apk --release --dart-define-from-file=../.env`
- Hasil: **`✓ Built build/app/outputs/flutter-apk/app-release.apk (98.9MB)`** (exit code `0`, waktu build `345.0s`, font icon tree-shaken `99.1%`).

---

## 12. Remaining Technical Debt
1. **Peringatan Deprekasi Android Toolchain**: Gradle `9.3.1`, AGP `9.1.1`, dan Kotlin `2.4.10` masih berfungsi normal untuk release APK saat ini, namun Flutter memberi warning agar di-upgrade ke versi minor berikutnya (Gradle >= 9.5.0, AGP >= 9.3.1, Kotlin >= 2.4.20) pada siklus maintenance berikutnya.
2. **Info Deprekasi SDK `package:flutter/material.dart`**: Flutter SDK v3.47.0-pre memunculkan 132 `info` `deprecated_member_use` agar migrasi bertahap ke `package:material_ui/material_ui.dart` saat stabil.
3. **Ukuran Widget Screen Besar**: Beberapa screen UI seperti `profile_screen.dart` (1.463 LOC), `unified_biodata_form.dart` (1.409 LOC), dan `neo_calendar.dart` (1.653 LOC) sudah bersih dari business logic & data access, namun bisa dipecah lagi menjadi sub-widget UI kecil untuk readability di iterasi berikutnya.
4. **End-to-End `integration_test/`**: Belum ada folder `frontend/integration_test/` untuk automated E2E di perangkat/emulator riil; dapat ditambahkan di fase QA berikutnya menggunakan `AppDependencies` yang kini sudah sepenuhnya injectable.
