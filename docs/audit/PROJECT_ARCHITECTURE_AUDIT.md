# Project Architecture Audit — OopsieEats

Tanggal Audit: 2026-12-03  
Branch: `feat/ui-ux-refinement`

## 1. Ringkasan Eksekutif
Aplikasi mobile OopsieEats dibangun menggunakan Flutter (`Dart ^3.13.4`) dengan pendekatan *feature-first* (`frontend/lib/features/`), state management `provider: ^6.1.2`, dan routing bawaan `Navigator` (`onGenerateRoute`). Backend menggunakan arsitektur hybrid pasca-migrasi: **Firebase** (Auth & Cloud Firestore) untuk autentikasi dan data terstruktur, serta **Supabase** (`supabase_flutter: ^2.18.3`) khusus untuk **Storage** (`food-history-images` privat dan `cms-public-media` publik) yang dijembatani menggunakan Firebase ID Token + RLS (`scripts/supabase_storage_rls.sql`).

Secara keseluruhan, fondasi keamanan Storage RLS, isolasi isolate untuk kompresi gambar, dan struktur fitur sudah solid. Namun terdapat beberapa celah arsitektural pada inisialisasi Firebase di `AuthRepository`, duplikasi sanitasi error, unsafe route casting, dan absennya layer `domain/` yang eksplisit.

---

## 2. Temuan Audit

### 2.1. Inisialisasi `AuthRepository` vs `Firebase.initializeApp()` Non-Fatal
- **Lokasi**: `frontend/lib/main.dart`, `frontend/lib/data/repositories/auth_repository.dart:56-57`
- **Kondisi Saat Ini**: `Firebase.initializeApp()` di `main.dart` dibungkus `try-catch` (dianggap non-fatal), tetapi `AuthRepository` langsung mengakses `fb.FirebaseAuth.instance` dan `FirebaseFirestore.instance` di constructor (tidak lazy seperti `MealRepository`).
- **Permasalahan**: Jika inisialisasi Firebase gagal atau terlambat, aplikasi akan langsung crash (`FirebaseException: No Firebase App '[DEFAULT]'`) saat konstruksi `AuthRepository` di `main.dart`.
- **Dampak terhadap Produk**: Crash saat startup pada perangkat dengan konektivitas/konfigurasi bermasalah.
- **Tingkat Prioritas**: **P0 / P1 (High)**
- **Rekomendasi Solusi**: Terapkan lazy getter dengan pengecekan `Firebase.apps.isNotEmpty` di `AuthRepository` (konsisten dengan `MealRepository`), atau jadikan kegagalan `Firebase.initializeApp()` sebagai fatal error dengan fallback UI yang informatif.

### 2.2. Unsafe Type Cast pada `onGenerateRoute`
- **Lokasi**: `frontend/lib/main.dart:312-316`
- **Kondisi Saat Ini**: `case AppRoutes.mealDetail: final mealId = settings.arguments as int? ?? 0;` melakukan unsafe cast `as int?`.
- **Permasalahan**: Jika `Navigator.pushNamed` mengirim argumen selain `int` (misal `String` atau `Map`), akan melempar `TypeError` runtime crash.
- **Dampak terhadap Produk**: Potensi crash saat navigasi ke detail makanan.
- **Tingkat Prioritas**: **P1 (Medium)**
- **Rekomendasi Solusi**: Gunakan type check aman seperti pada `articleDetail`:
  ```dart
  final args = settings.arguments;
  final mealId = args is int ? args : 0;
  ```

### 2.3. Duplikasi Logika Sanitasi Error
- **Lokasi**: `frontend/lib/core/error_handler.dart` (`ApiException.friendlyMessage`) dan `frontend/lib/data/repositories/auth_repository.dart` (`AuthRepository.sanitizeErrorMessage`)
- **Kondisi Saat Ini**: Logika sanitasi pesan error (pengecekan `Exception`, `package:`, `firestore`, `AIza`, `sb_`, dll.) terduplikasi di dua tempat.
- **Permasalahan**: Inkonsistensi pesan error antar fitur dan beban maintenance ganda setiap kali ada pola sensitif baru yang harus disaring.
- **Dampak terhadap Produk**: Risiko kebocoran detail teknis/stack trace jika salah satu fungsi tidak diperbarui.
- **Tingkat Prioritas**: **P1 (Medium)**
- **Rekomendasi Solusi**: Satukan seluruh logika sanitasi ke satu utility terpusat di `core/error_handler.dart` dan panggil dari seluruh repository.

### 2.4. Global Error Handler Belum Terhubung ke Monitoring Produksi
- **Lokasi**: `frontend/lib/main.dart:54-64` (`FlutterError.onError` & `PlatformDispatcher.instance.onError`)
- **Kondisi Saat Ini**: Global error handler hanya melakukan `debugPrint` di `kDebugMode` dan tidak mengirim error ke layanan monitoring di `kReleaseMode`.
- **Permasalahan**: Crash atau unhandled async error di perangkat pengguna produksi tidak tercatat/terpantau.
- **Dampak terhadap Produk**: Blind spot terhadap bug produksi dan sulit melakukan root-cause analysis.
- **Tingkat Prioritas**: **P2 (Medium)**
- **Rekomendasi Solusi**: Integrasikan `FirebaseCrashlytics` (atau logger produksi terstruktur) pada `FlutterError.onError` dan `PlatformDispatcher.instance.onError` untuk build release.

### 2.5. Tidak Ada Layer `domain/` Eksplisit
- **Lokasi**: `frontend/lib/`
- **Kondisi Saat Ini**: Business logic tersebar antara `core/` (`nutrition_calculator.dart`, `age_calculator.dart`), `data/repositories/` (`MealRepository`), dan `features/*/providers/`.
- **Permasalahan**: Coupling antara UI/Provider dan Data layer lebih tinggi, menyulitkan pemisahan unit test pure-domain.
- **Dampak terhadap Produk**: Skalabilitas menurun saat menambah fitur kompleks seperti AI Agent orchestration.
- **Tingkat Prioritas**: **P2 (Low-Medium)**
- **Rekomendasi Solusi**: Pertahankan struktur saat ini untuk fitur CRUD yang sudah stabil (hindari over-engineering), namun tempatkan arsitektur **AI Agent** baru di layer `domain/` atau `core/ai/` yang terpisah bersih dari UI dan provider model spesifik.

### 2.6. Struktur Direktori Testing (`frontend/test/`)
- **Lokasi**: `frontend/test/` (43 file test menggunakan `flutter_test` dan `mocktail`)
- **Kondisi Saat Ini**: Seluruh unit test, widget test, repository test, dan contract test berada flat di root `frontend/test/`.
- **Permasalahan**: Seiring bertambahnya test suite (termasuk test AI Agent), struktur flat menyulitkan pengelompokan eksekusi CI.
- **Dampak terhadap Produk**: Maintainability jangka panjang.
- **Tingkat Prioritas**: **P3 (Low)**
- **Rekomendasi Solusi**: Kelompokkan test secara bertahap ke subdirektori (`unit/`, `widget/`, `contract/`) tanpa memutus skrip CI yang ada.

---

## 3. Status Integrasi Supabase & Migrasi
- **Kredensial**: Aman. `SupabaseConfig` membaca `SUPABASE_URL` dan `SUPABASE_ANON_KEY` via `String.fromEnvironment`, tanpa `service_role` key di client.
- **Keamanan Storage**: `SupabaseStorageService` menerapkan validasi path (`isSafeIdentifier`, `isSafePath`), kompresi gambar di background isolate, dan cache signed URL dengan TTL 1 jam yang di-evict saat logout.
- **RLS**: `scripts/supabase_storage_rls.sql` sudah menerapkan Firebase Third-Party Auth JWT validation, isolasi folder per-UID, dan `RESTRICTIVE` guard policies. Skrip verifikasi lokal & staging tersedia (`verify_supabase_rls_local.mjs`, `verify_supabase_rls_staging.mjs`).
- **Kesimpulan**: Tidak ada regresi pada migrasi Supabase; integrasi ini siap dipertahankan.
