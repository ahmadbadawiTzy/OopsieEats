# OopsieEats V3 — Portable Responsive Guidelines (Phone & Tablet)

Tanggal: 2026-12-03

## 1. Smartphone Profiles (`320px`, `360px`, `390px`, `430px`)
- **Navigation**: Bottom Navigation Bar (`60px` height, 4 tab: `Beranda`, `Riwayat`, `Artikel`, `Profil`).
- **Layout**: Single-column vertical auto-layout dengan safe-area top padding (`44–56px`) dan horizontal margin `16px` (`320px`) hingga `24px` (`390–430px`).
- **Scroll**: Frame panjang (`setup`, `home`, `history`, `detail`, `articles`, `profile`, `about`) menggunakan `clip: true` dan `overflow: "vertical"`.

## 2. Tablet Profiles (`600px`, `768px`, `834px`, `1024px` iPad)
- **Navigation**: **Tablet Navigation Rail** (`84px` fixed width di sisi kiri, berlogo apel hijau + 4 tujuan tab).
- **Adaptive Compositions**:
  - `768px` Portrait: 2-kolom seimbang pada Dashboard (Hero Calorie di kiri, Ringkasan Makan di kanan).
  - `1024px` iPad Landscape: **Master-Detail Split View** untuk Riwayat & Detail Makanan (List Pane `360px` + Detail Pane `fill`).
- **Scope Exclusion**: Tidak ada layout Desktop/Web pada V3.
