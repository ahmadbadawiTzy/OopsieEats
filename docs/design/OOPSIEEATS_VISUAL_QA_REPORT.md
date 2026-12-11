# OopsieEats V2 — Visual QA Report

Tanggal: 2026-12-03

## 1. Proses Render & Inspeksi Visual Aktual
Seluruh layar utama V2 dirender menjadi PNG via FigCraft MCP (`screenshot`) dan diinspeksi langsung secara visual:
- `5928` (`V2 Light / Onboarding 1`)
- `5962` (`V2 Light / Home Dashboard`)
- `5998` (`V2 Dark / Home Dashboard`)
- `6031` (`V2 Light / Konfirmasi Makanan`)
- `6089` (`V2 Dark / Konfirmasi Makanan`)
- `6048` (`V2 Light / Tentang OopsieEats`)
- `6106` (`V2 Responsive Web 1024px / Dashboard`)

## 2. Cacat yang Ditemukan & Diperbaiki Saat QA
1. **Default White Fill pada Wrapper Auto-Layout FigCraft**:
   - *Temuan*: Frame wrapper layout (`Greeting Bar`, `Kcal Stack`, `Macro Bars`, `Meal Info`, `Brand Row`) awalnya menampilkan kotak putih di atas kartu hitam/lime/dark mode.
   - *Perbaikan*: Menetapkan `fill: "none"` pada seluruh 28 node wrapper melalui `batch` `node.set`, lalu merender ulang dan memverifikasi hasilnya bersih 100%.
2. **Text Clipping pada Subtitle Halaman Tentang (`6054`)**:
   - *Temuan*: Teks `"Pemindai makanan & pencatat gizi Indonesia"` terpotong di tepi kanan (`...gizi Ind`).
   - *Perbaikan*: Menerapkan `sizingH: "fill"` dan `textAutoResize: "height"`, lalu merender ulang dan memverifikasi teks membungkus 2 baris dengan rapi.

## 3. Batasan yang Diketahui
- Prototipe visual V2 disimpan dalam `Page 2` berdampingan dengan `Page 1` legacy (216 frames & 679 interaksi) di `docs/design/OopsieEats.figcraft` (`4,711,776 bytes`).
- Layar sekunder lanjutan (`Portion`, `History`, `Detail`, `Articles`, `Profile`) pada V2 dapat dilanjutkan mengikuti komponen & token V2 yang sudah terverifikasi tanpa mengubah struktur dasar.
