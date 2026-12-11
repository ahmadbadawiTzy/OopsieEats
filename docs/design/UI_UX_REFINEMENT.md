# UI/UX Refinement & Design System Specification — OopsieEats

Tanggal: 2026-12-03  
Branch: `feat/ui-ux-refinement`

## 1. Arah Desain (Design Direction)
OopsieEats mengusung **Mature Neo-Brutalism** yang dipadukan dengan **Editorial-Inspired Interface**:
- **Identitas Visual**: Logo apel hijau OopsieEats tetap menjadi jangkar brand.
- **Aturan Ketat**:
  - **0% Warna Pink/Magenta/Rose**.
  - **0% Emoji sebagai pengganti icon** — wajib menggunakan Material Icons Rounded via `AppIcons`.
  - **Functional Minimalism**: Setiap border (`2.0px`), hard offset shadow (`Offset(3, 3)`), dan blok warna harus memiliki fungsi hierarki atau interaksi, bukan sekadar dekorasi administratif.

---

## 2. Evaluasi UX Per Fitur Utama

| Fitur | Kondisi & Masalah Saat Ini | Rekomendasi Refinement |
|---|---|---|
| **1. Onboarding** | Sudah baik dengan `OnboardingTokens`, namun memiliki alias warna duplikat dan 1 `CircularProgressIndicator` langsung. | Konsolidasikan token ke `NeoTokens`; pastikan skip & CTA memiliki `Semantics` label jelas. |
| **2. Authentication** | Sanitasi error terduplikasi di `AuthRepository`; feedback error sudah ramah. | Gunakan `LoadingIndicator` terpusat dan satukan sanitasi error di `core/error_handler.dart`. |
| **3. User Biodata** | `UnifiedBiodataForm` sudah terstruktur dengan validasi. | Tambahkan `Semantics` pada selector gender/aktivitas dan pastikan *keyboard avoidance* mulus di layar kecil. |
| **4. Home Dashboard** | Sudah menggunakan `LoadingIndicator` dan `NeoCard`, namun masih banyak `fontSize` inline. | Terapkan `NeoTypography` untuk angka kalori hero vs label sekunder; hindari kesan dashboard administratif dengan menjaga *whitespace* editorial. |
| **5. Food Scanning** | Menggunakan `CircularProgressIndicator` langsung (`scanner_screen.dart:106`); error TFLite tertelan generik. | Ganti ke `LoadingIndicator` dengan pesan progresif ("Menganalisis foto...", "Memetakan nutrisi TKPI..."). |
| **6. AI Recognition Results** | Menampilkan hasil 29 kelas + flag `lowConfidence` (`< 0.30`). | Berikan visual badge yang jelas untuk `lowConfidence` (warna `NeoTokens.hazard` + opsi koreksi manual / cari makanan). |
| **7. Nutrition Information** | Data TKPI/USDA sudah akurat, namun kartu nutrisi minim `Semantics`. | Tambahkan `Semantics` pada progress bar makronutrien (Karbo, Protein, Lemak) dan terapkan `NeoTypography.title` / `caption`. |
| **8. Food History** | Sudah memakai `LoadingIndicator` dan `NeoImageThumbnail`. | Pastikan *empty state* memiliki CTA langsung ke Scanner dan *error state* menyediakan tombol Retry yang jelas. |
| **9. Profile** | `profile_screen.dart:582` masih memakai `CircularProgressIndicator` langsung. | Seragamkan dengan `LoadingIndicator` dan rapikan hierarki kartu menu. |
| **10. Account Settings** | Fitur dasar berjalan baik, namun `darkTheme` belum lengkap. | Lengkapi `AppTheme.darkTheme` agar dialog/bottom sheet di pengaturan tetap Neo-Brutalist saat mode gelap aktif. |

---

## 3. Penyempurnaan Design System

### 3.1. Token Terpusat (`NeoTokens` & `NeoTypography`)
- **Color Tokens**: Jadikan `NeoTokens` sebagai *single source of truth*. Deprecate alias duplikat (`acidLime`, `electricLime`, `vividYellow`, dll.) dan gunakan nama kanonik: `primaryGreen`, `lime`, `hazard`, `cobalt`, `alert`, `tangerine`, `lilac`, `cyan`, `paper`, `ink`, `surfaceDark`. Tambahkan `NeoTokens.barrierScrim`.
- **Typography Tokens (`NeoTypography`)**:
  - `display`: 32px, Bold (`w800`), height 1.15 (angka kalori hero / headline utama)
  - `headline`: 24px, Bold (`w700`), height 1.2 (judul halaman)
  - `title`: 18px, SemiBold (`w700`), height 1.3 (judul kartu / section)
  - `body`: 14px, Regular/Medium (`w500`), height 1.45 (konten utama)
  - `label`: 13px, Bold (`w700`), height 1.2 (tombol, badge, tab)
  - `caption`: 12px, Medium (`w500`), height 1.3 (metadata, timestamp, unit)
- **Spacing & Radius**: Pertahankan sistem grid 4px/8px (`4, 8, 12, 16, 24, 32`) dan radius konsisten (`8, 12, 16, 999`).
- **Elevation & Border**: Sinkronkan dokumentasi dengan nilai aktual: `borderWidth = 2.0`, `shadowOffset = Offset(3, 3)`.

### 3.2. Komponen & States
- **Dark Mode Parity**: Lengkapi `AppTheme.darkTheme` untuk `elevatedButtonTheme`, `outlinedButtonTheme`, `inputDecorationTheme`, `dialogTheme`, `bottomSheetTheme`, `popupMenuTheme`, dan `dividerTheme`.
- **Loading States**: Wajib menggunakan `LoadingIndicator` untuk page/section loading; `CircularProgressIndicator` hanya untuk inline button/thumbnail kecil.
- **Accessibility**: Target minimum tap area `48x48dp` dan penambahan `Semantics(label: ..., button: true)` pada seluruh kartu interaktif dan grafik nutrisi.
