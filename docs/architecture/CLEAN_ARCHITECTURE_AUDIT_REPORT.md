# OopsieEats Flutter — Comprehensive Architecture Audit Report (Pre-Migration)

**Tanggal Audit:** 12 Desember 2026  
**Branch Migrasi:** `refactor/clean-architecture` (bercabang dari `feat/ui-ux-refinement` @ `23d5915`)  
**Cakupan:** Seluruh 101 berkas Dart pada `frontend/lib/` dan 51 berkas pengujian pada `frontend/test/`.

---

## 1. Ringkasan Eksekutif & Baseline Metrics

| Metrik | Nilai Saat Ini (Pre-Migration) |
| :--- | :--- |
| Total berkas di `frontend/lib/` | 101 berkas Dart |
| Total berkas pengujian di `frontend/test/` | 51 berkas (374 test lulus 100%) |
| State Management aktif | `provider` (`^6.1.2`) + `ChangeNotifier` |
| Dependency Injection | Manual wiring langsung di `main.dart` (248 baris) via `MultiProvider` |
| Backend & Infrastruktur | Firebase Auth + Cloud Firestore + Google Sign-In + Supabase Storage/Edge Functions + On-Device TFLite YOLO (29 kelas) + `flutter_secure_storage` |
| Siklus Dependensi (Circular Dependencies) | 0 |
| Pemisahan Domain / Data / Presentation | **Belum ada Domain Layer nyata** (`lib/data/models/` dipakai langsung oleh UI, Provider, dan Core) |

---

## 2. Temuan Pelanggaran Arsitektur (10 Kategori Audit)

### 2.1 Business Logic & Direct Data Access di UI (Presentation Layer)
Sejumlah screen dan widget langsung mengakses repository/service dari `BuildContext` tanpa melalui Controller/Provider maupun Use Case:
- `features/dashboard/screens/dashboard_screen.dart` (L197, L219, L368): langsung memanggil `context.read<ArticleRepository>()` dan `context.read<MealRepository>()`.
- `features/article/screens/article_list_screen.dart` (L56, L93) & `article_detail_screen.dart` (L85): belum memiliki provider/controller; langsung memanggil `ArticleRepository` dari `StatefulWidget`.
- `features/meals/screens/meal_detail_screen.dart` (L42): langsung memanggil `context.read<MealRepository>().getMealDetail(...)`.
- `features/scanner/screens/scanner_screen.dart` (L30), `detection_confirmation_screen.dart` (L21, L35), dan `food_search_modal.dart` (L14): langsung menerima/memanggil `FoodRepository`.
- `features/profile/screens/profile_screen.dart` (L315): mengimpor langsung `SupabaseStorageService.isSupportedImageFormat(bytes)`.
- `features/splash/screens/splash_screen.dart` (L126) & `features/onboarding/screens/onboarding_screen.dart` (L82): mengakses langsung `ApiClient` dari UI.
- `shared/widgets/neo_image_thumbnail.dart` (L125, L438): mengimpor dan memanggil langsung `SupabaseStorageService`.

### 2.2 Ketergantungan Langsung ke Firebase / Supabase di Presentation Layer
- `features/scanner/providers/scan_flow_provider.dart` (L3, L358, L379, L418): mengimpor `package:firebase_auth/firebase_auth.dart` dan `SupabaseStorageService` secara langsung di `ChangeNotifier`, mengambil `FirebaseAuth.instance.currentUser?.uid`, lalu melakukan upload foto + rollback manual di Presentation Layer.

### 2.3 Repository Mencampur Business Logic, Multi-Backend Queries, & Caching (God Repositories)
- `data/repositories/auth_repository.dart` (**1.039 LOC**): mencampur autentikasi Email/Password, Google Sign-In, sinkronisasi Firestore, manajemen session `ApiClient`, re-authentication, **dan seluruh workflow Account Deletion** (Firestore + Supabase Storage + Edge Function `user-account-service` + Firebase Auth delete).
- `data/repositories/profile_repository.dart` (**623 LOC**): mencampur Firestore profile CRUD, kalkulasi BMR/TDEE, avatar preset, serta upload/sign/delete foto profil Supabase.
- `data/repositories/dashboard_repository.dart` (**208 LOC**): mencampur query Firestore (`meals` & `users`) dengan logika domain perhitungan persentase target kalori dan makronutrien.
- `data/repositories/food_repository.dart` (**249 LOC**): mencampur akses Firestore, fallback lokal `assets/data/seed_foods.json` (memakai `rootBundle` Flutter!), eksekusi `YoloDetector`, dan aturan domain pemetaan status `mapped`/`unmapped`/`lowConfidence`.
- `data/repositories/meal_repository.dart` (**294 LOC**): mencampur kalkulasi gizi per porsi, query Firestore, dan cascade delete gambar Supabase.

### 2.4 Service Dengan Tanggung Jawab Terlalu Banyak
- `data/services/supabase_storage_service.dart` (**842 LOC**): menangani validasi magic bytes gambar, kompresi gambar (isolate), signed URL caching, upload/delete food image, upload/delete profile photo, pembersihan folder user, **dan** orkestrasi pemanggilan Edge Function `user-account-service` untuk penghapusan akun.
- `data/api_client.dart`: nama class historis (`ApiClient`) menyesatkan karena tidak melakukan HTTP call sama sekali — sebenarnya adalah wrapper `FlutterSecureStorage` untuk token, session cache, dan status onboarding.

### 2.5 Pelanggaran Arah Dependensi (Dependency Inversion Violations)
- **Core → Data**: `core/nutrition_calculator.dart` mengimpor `data/models/profile.dart`; `core/ai/tools/deterministic_tools.dart` mengimpor `data/repositories/food_repository.dart` dan `data/models/food.dart`.
- **Data → Feature Presentation/Utils**: `data/models/article.dart` mengimpor `features/article/utils/editorial_content_parser.dart`.
- **Provider → UI Shared Widget**: `features/dashboard/providers/dashboard_provider.dart` dan `features/meals/providers/meal_history_provider.dart` mengimpor `shared/neo/neo_calendar.dart` hanya untuk helper `normalizeLocalDate`.

### 2.6 Model Data Digunakan Langsung oleh UI
Seluruh screen & widget menggunakan langsung class di `lib/data/models/` (`User`, `UserProfile`, `DailyTarget`, `FoodItem`, `DetectionItem`, `MealRecord`, `DailyDashboard`, `ArticleItem`) yang mencampurkan representasi domain dengan `fromJson`/`toJson` serta parsing `Timestamp`/Firestore.

### 2.7 Duplikasi Business Logic
- Aturan kelengkapan biodata (`heightCm >= 50 && weightKg >= 20 && (birthDate != null || age > 0) && sex.isNotEmpty && activityLevel.isNotEmpty`) terduplikasi di `User.fromJson`, `AuthRepository._extractProfileComplete`, `ProfileProvider.isProfileComplete`, dan `UnifiedBiodataForm`.
- Pola pengambilan UID user (`FirebaseAuth.currentUser?.uid` fallback ke `ApiClient.getToken()`) terduplikasi di `DashboardRepository`, `MealRepository`, `ProfileRepository`, dan `ScanFlowProvider`.
- Logika kalkulasi persentase target (`consumed / target * 100`) terduplikasi antara `DailyDashboard.withUpdatedTarget` dan `DashboardRepository.getDailyDashboard`.

### 2.8 Global State & Wiring Tidak Terstruktur
- `main.dart` (370 baris) mencampur bootstrap error boundaries, inisialisasi Firebase/Supabase, konstruksi manual 6 repository + 5 provider, cross-provider callbacks (`authProvider.onLogout`, `profileProvider.onProfileUpdated`, `apiClient.onUnauthorized`), serta seluruh definisi routing & route guard `onGenerateRoute`.

### 2.9 Error Handling Belum Berlapis (No Failure / Result Separation)
- Seluruh layer hanya memakai satu `ApiException` (`lib/core/error_handler.dart`) dengan pola `try/catch` ad-hoc di tiap provider/screen. Belum ada pemisahan tegas antara **Data Exceptions**, **Domain Failures** (`Failure` sealed hierarchy + `Result<T>`), dan **ErrorMapper** terpusat.

### 2.10 Dead Code / Unreferenced Production Files
- `core/ai/agent_orchestrator.dart` (hanya direferensikan di unit test, belum terdaftar di DI container).
- `core/routes.dart` memiliki `AppRoutes.foodSearch` yang tidak punya route handler (karena pencarian makanan ditampilkan sebagai modal bottom sheet).

---

## 3. Dependency Graph Sebelum Migrasi

```mermaid
flowchart TD
    UI[Screens & Widgets] --> Providers[ChangeNotifier Providers]
    UI -->|Violation: Direct Read| Repos[Concrete Repositories]
    UI -->|Violation: Direct Read| Services[SupabaseStorageService / ApiClient]
    Providers -->|Concrete Coupling| Repos
    Providers -->|Violation| FB[Firebase Auth SDK]
    Providers -->|Violation| Services
    Providers -->|Violation| SharedUI[shared/neo/neo_calendar.dart]
    Repos --> FB
    Repos --> FS[Cloud Firestore]
    Repos --> SB[Supabase SDK]
    Repos --> ML[TFLite YOLO]
    DataModels[data/models/*] -->|Violation: Reverse Dep| FeatureUtils[features/article/utils]
    Core[core/nutrition_calculator & core/ai] -->|Violation: Reverse Dep| DataModels
    Core -->|Violation: Reverse Dep| Repos
```

---

## 4. Rencana Migrasi Bertahap (Incremental Migration Plan)

1. **Core Abstractions & Error Handling**: `core/result/result.dart`, `core/failures/*`, `core/errors/*`, `core/utils/` (`date_utils.dart`, `age_calculator.dart`, `image_format_validator.dart`), `core/logging/app_logger.dart`, `core/storage/session_storage.dart`, `core/storage/media_storage_gateway.dart`, `core/ai/food_detector_engine.dart`.
2. **Infrastructure Layer**: `infrastructure/firebase/`, `infrastructure/supabase/`, `infrastructure/local/`, `infrastructure/ai/` (29 kelas YOLO tetap 100% identik).
3. **Domain & Data & Presentation Per Feature** (secara inkremental + test di setiap tahap):
   - `features/nutrition/` (pure-Dart `DailyTarget`, `NutritionCalculatorService`, UseCases)
   - `features/biodata/` (pure-Dart `UserProfile`, `BiodataValidator`, UseCases, `BiodataScreen`, `UnifiedBiodataForm`)
   - `features/authentication/` (`User`, `IAuthRepository`, UseCases, Remote/Local DataSources, `AuthRepositoryImpl`, `AuthProvider`, Auth screens)
   - `features/account_deletion/` (`IAccountDeletionRepository`, `DeleteAccountUseCase`, Remote DataSource, `AccountDeletionRepositoryImpl`, `DeleteAccountScreen`)
   - `features/profile/` & `features/settings/` (`IProfileRepository`, UseCases, DataSources, `ProfileRepositoryImpl`, `ProfileProvider`, `ProfileScreen`, `AboutScreen`, `AccountSettingsScreen`)
   - `features/meal_history/` (`MealRecord`, `IMealRepository`, UseCases, DataSources, `MealRepositoryImpl`, `MealHistoryProvider`, `MealHistoryScreen`, `MealDetailScreen`)
   - `features/food_scanning/` (`FoodItem`/`DetectionItem`, `IFoodRepository`, UseCases termasuk `SubmitScannedMealUseCase`, DataSources, `FoodRepositoryImpl`, `ScanFlowProvider`, Scanner screens + `FoodSearchModal`)
   - `features/articles/` (`ArticleItem`, `EditorialContentParser`, `IArticleRepository`, UseCases, DataSource, `ArticleRepositoryImpl`, `ArticleProvider`, Article screens)
   - `features/dashboard/` (`DailyDashboard`, `IDashboardRepository`, `GetDailyDashboardUseCase`, DataSource, `DashboardRepositoryImpl`, `DashboardProvider`, `DashboardScreen`)
   - `features/onboarding/` & `features/splash/` (memakai UseCases onboarding/session, bukan `ApiClient` langsung)
4. **Centralized DI & App Shell**: `app/di/`, `app/router/`, `app/bootstrap.dart`, `app/app.dart`, thin `main.dart`.
5. **Shared Design System Alignment**: `shared/design_system/` + `MediaUrlResolver` pada `NeoImageThumbnail` (zero direct Supabase di `shared/`).
6. **Cleanup & Automated Architecture Enforcement**: Pindahkan seluruh test imports ke struktur baru, hapus file legacy tak terpakai, tambah `test/architecture_boundary_test.dart`, plus unit/widget tests untuk Domain/Data/Presentation layers.
7. **Final Validation**: `flutter analyze --no-pub`, `flutter test --no-pub`, `flutter build apk --release --dart-define-from-file=../.env`.
