# OopsieEats V3 — Design Quality Audit (Anti-Slop & M3 Expressive)

Tanggal: 2026-12-03  
Skill Acuan: `unslop`, `m3-expressive`, `frontend-design`, `figcraft`

## 1. Masalah yang Ditemukan Sebelum Overhaul
1. **Logo Dibungkus Kotak Generik**: `apple.png` sebelumnya dibungkus rectangle putih + border tebal di semua layar.
2. **Home Terlalu Kosong**: Tidak memiliki progress bar kalori terhadap target, kurang konteks fitur `LatestArticlesSection`, dan memiliki ruang kosong mati >250px.
3. **Meal History Terlalu Polos**: Hanya berisi 1 baris teks + 1 card tanpa date strip, ringkasan makro harian, maupun prompt aksi lanjutan.
4. **Articles Seperti Katalog Generik**: Hanya 1 card identik tanpa variasi ritme layout editorial dan tanpa category filter chips.
5. **Ketidaksetaraan Light vs Dark Mode**: Layar Dark pada Home, Portion, Articles, dan Profile kehilangan beberapa elemen dibanding Light Mode.

## 2. Perbaikan yang Diterapkan
- **Logo**: Seluruh pembungkus kotak/stroke dihapus (`cornerRadius: 0, stroke: none`). *Catatan jujur*: berkas bitmap `apple.png` hasil crop Play Store masih memiliki latar putih bawaan yang tampak di Dark Mode; untuk implementasi Flutter, gunakan vektor `OopsieEatsLogoMark` transparan.
- **Home (`6830`, `6875`)**: Penambahan progress bar kalori (`202 / 2.000 kkal · 10%`), 3 macro cards (`Cobalt`/`Tangerine`/`Lilac`), Expressive Full-Pill Scan CTA (`YOLO 29 kelas · Berjalan offline`), Recent Meal Card `Bakso`, Editorial Teaser (`LatestArticlesSection`), dan M3 Expressive Pill Bottom Nav — **100% parity Light & Dark**.
- **Meal History (`6917`, `6953`)**: Penambahan 5-day Horizontal Date Strip (`Kam 3` aktif `#CCFF00`), Daily Summary Banner, Grouped Meal Entry `Makan siang` dengan foto `80x80`, dan Next Meal Prompt — **100% parity Light & Dark**.
- **Articles (`6989`, `7019`)**: Penambahan Search Pill, Category Chips (`Semua`, `Panduan gizi`, `Porsi`), Editorial Featured Hero (`nasi-goreng.jpg`), dan Secondary Horizontal Editorial Row (`bakso.jpg`) — **100% parity Light & Dark**.
- **Dark Mode Parity**: Menambahkan 4 quick-preset pills di `11 Dark Portion` dan Menu Card lengkap di `16 Dark Profile`.
