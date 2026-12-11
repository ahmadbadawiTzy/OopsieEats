# UI/UX & Design System Audit — OopsieEats

Tanggal Audit: 2026-12-03  
Branch: `feat/ui-ux-refinement`

## 1. Ringkasan Kepatuhan Visual
Audit terhadap `frontend/lib/` menunjukkan kepatuhan yang sangat baik terhadap aturan visual dasar OopsieEats:
- **Warna Pink**: **PATUH (0 temuan)** — tidak ditemukan warna pink/magenta/rose di `frontend/lib/`.
- **Emoji sebagai Pengganti Icon**: **PATUH (0 temuan)** — tidak ditemukan karakter emoji pada kode UI.
- **Material Icons Rounded via `AppIcons`**: **PATUH (100%)** — seluruh icon di `shared/neo/` dan `features/` menggunakan `AppIcons.*` (`Icons.*_rounded`).

---

## 2. Temuan Audit

### 2.1. Ketidaklengkapan `AppTheme.darkTheme` dibanding `lightTheme`
- **Lokasi**: `frontend/lib/core/theme.dart` (`AppTheme.darkTheme`, baris 220–258)
- **Kondisi Saat Ini**: `darkTheme` hanya mengonfigurasi `colorScheme`, `appBarTheme`, dan `cardTheme`. Komponen `elevatedButtonTheme`, `outlinedButtonTheme`, `inputDecorationTheme`, `dialogTheme`, `bottomSheetTheme`, `popupMenuTheme`, dan `dividerTheme` tidak didefinisikan (berbeda dengan `lightTheme`).
- **Permasalahan**: Jika tema gelap diaktifkan, tombol, input form, dialog, dan bottom sheet akan jatuh ke default Material 3 dan kehilangan identitas Neo-Brutalist (border tebal & kontras tinggi).
- **Dampak terhadap Produk**: Pengalaman visual tidak konsisten dan terlihat belum selesai pada mode gelap.
- **Tingkat Prioritas**: **P1 (Medium)**
- **Rekomendasi Solusi**: Lengkapi `darkTheme` dengan theme komponen yang setara dengan `lightTheme` menggunakan token `NeoTokens.surfaceDark` dan `NeoTokens.white` untuk border.

### 2.2. Tidak Ada Typography Scale Terpusat (305 Inline `fontSize`)
- **Lokasi**: Seluruh `frontend/lib/features/` (305 kemunculan `fontSize:` inline) dan `frontend/lib/core/neo_tokens.dart`
- **Kondisi Saat Ini**: `NeoTokens` belum menyediakan token tipografi (`NeoTypography`), sehingga screen dan widget mendefinisikan `TextStyle(fontSize: ...)` secara inline.
- **Permasalahan**: Sulit menjaga konsistensi skala tipografi, line-height, dan letter-spacing antar halaman, serta menyulitkan penyesuaian ukuran teks secara global.
- **Dampak terhadap Produk**: Hierarki visual antar halaman (misal Dashboard vs Profile vs Article) berisiko tidak seragam.
- **Tingkat Prioritas**: **P1 (Medium)**
- **Rekomendasi Solusi**: Tambahkan `NeoTypography` di `neo_tokens.dart` (atau `core/neo_typography.dart`) berisi skala teks standar (`display`, `headline`, `title`, `body`, `label`, `caption`) dan migrasikan secara bertahap.

### 2.3. Inkonsistensi Komponen Loading (`LoadingIndicator` vs `CircularProgressIndicator`)
- **Lokasi**: `profile_screen.dart:582`, `onboarding_screen.dart:394`, `scanner_screen.dart:106`, `article_detail_screen.dart:169`, `article_list_screen.dart:952`
- **Kondisi Saat Ini**: Sebagian halaman sudah menggunakan `LoadingIndicator` (komponen Neo-Brutalist), namun 5 lokasi tersebut masih memakai `CircularProgressIndicator` standar Material untuk loading state.
- **Permasalahan**: Tampilan loading state antar fitur tidak seragam.
- **Dampak terhadap Produk**: Mengurangi kesan *crafted* dan konsistensi brand Neo-Brutalist.
- **Tingkat Prioritas**: **P2 (Medium)**
- **Rekomendasi Solusi**: Gunakan `LoadingIndicator` untuk full-page/section loading state di `article_list_screen.dart`, `article_detail_screen.dart`, dan `scanner_screen.dart`, serta sisakan `CircularProgressIndicator` hanya untuk inline button/image placeholder berukuran kecil.

### 2.4. Cakupan Accessibility (`Semantics`) Masih Terbatas
- **Lokasi**: `frontend/lib/` (hanya ditemukan 11 widget `Semantics(` di seluruh `lib/`)
- **Kondisi Saat Ini**: Komponen inti seperti `NeoIconButton` sudah memiliki `Tooltip`, `NeoMotion.getDuration` sudah mematuhi `disableAnimations` (reduced motion), dan `NeoTokens.foregroundFor` sudah menjaga rasio kontras WCAG. Namun fitur `scanner`, `meals`, `article`, `auth`, dan `profile` belum membungkus kartu/elemen interaktif dengan `Semantics` label yang deskriptif.
- **Permasalahan**: Pengguna screen reader (TalkBack/VoiceOver) pada halaman scanner, riwayat makan, dan artikel berpotensi mendapat pembacaan label yang kurang informatif.
- **Dampak terhadap Produk**: Aksesibilitas aplikasi belum optimal untuk pengguna dengan keterbatasan penglihatan.
- **Tingkat Prioritas**: **P2 (Medium)**
- **Rekomendasi Solusi**: Tambahkan `Semantics(label: ..., button: true)` pada kartu interaktif, tombol aksi custom (`GestureDetector`), dan indikator progres nutrisi di fitur `dashboard`, `meals`, `scanner`, dan `article`.

### 2.5. Duplikasi Alias Warna & Inkonsistensi Komentar Token
- **Lokasi**: `frontend/lib/core/neo_tokens.dart`, `frontend/lib/core/theme.dart`, `frontend/lib/features/onboarding/models/onboarding_tokens.dart`
- **Kondisi Saat Ini**:
  - Komentar di `theme.dart` dan `neo_tokens.dart` menyebut border `2.5px` dan shadow `Offset(4, 4)`, padahal nilai aktual `NeoTokens.borderWidth = 2.0` dan `NeoTokens.shadowOffset = Offset(3, 3)`.
  - `AppTheme` masih menyimpan hex hardcoded (`primaryGreenDark`, `secondaryGreen`, dll.) di luar `NeoTokens`.
  - `NeoTokens` dan `OnboardingTokens` memiliki banyak alias untuk warna yang sama (`acidLime`/`electricLime`/`mintGreen` -> `lime`).
- **Permasalahan**: Meningkatkan beban kognitif developer dan memecah *single source of truth* warna.
- **Dampak terhadap Produk**: Risiko inkonsistensi pemilihan warna pada pengembangan fitur baru.
- **Tingkat Prioritas**: **P3 (Low)**
- **Rekomendasi Solusi**: Sinkronkan komentar dokumentasi dengan nilai aktual, pindahkan konstanta warna turunan ke `NeoTokens`, dan deprecate alias warna lama secara bertahap.

### 2.6. Hardcoded `Colors.*` pada `NeoSplashBadge` dan `NeoDialog`
- **Lokasi**: `frontend/lib/features/splash/widgets/neo_splash_badge.dart:78,82`, `frontend/lib/shared/neo/neo_dialog.dart:44`
- **Kondisi Saat Ini**: Menggunakan `Color(0xFF16A34A)`, `Colors.white`, dan `Colors.black54` secara langsung.
- **Permasalahan**: Menyimpang dari `NeoTokens`.
- **Dampak terhadap Produk**: Minimal, namun mengurangi kebersihan design system.
- **Tingkat Prioritas**: **P3 (Low)**
- **Rekomendasi Solusi**: Ganti dengan `NeoTokens.paper`, `AppTheme.secondaryGreen`, dan definisikan `NeoTokens.barrierScrim` untuk `neo_dialog.dart`.
