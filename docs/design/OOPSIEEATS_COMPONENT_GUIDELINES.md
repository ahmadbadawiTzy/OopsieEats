# OopsieEats Component & Interaction Guidelines

Tanggal: 2026-12-03

## 1. Button Hierarchy & Placement
- **Primary (`52–54px` height, radius `12px`, `#CCFF00`, border `2px`)**: 1 aksi utama per layar/section (`Berikutnya`, `Masuk`, `Pindai Makanan Sekarang`, `Atur porsi`).
- **Secondary (`48–52px` height, radius `12px`, `#FFFFFF`/`#242424`, border `2px`)**: Aksi alternatif (`Lanjutkan dengan Google`, `Ganti makanan`).
- **Tertiary (no fill, no border)**: Aksi sekunder ringan seperti `Lewati` di kanan atas Onboarding.
- **Destructive (`#FFE5E5`/`#451414`, border `#DC2626`)**: Dipisahkan jelas dari aksi normal (`Hapus` di samping Secondary pada Konfirmasi Makanan).

## 2. Typography Scale (`NeoTypography`)
- **Display**: `34px Bold` (Angka kalori hero `202 kkal`, headline Onboarding)
- **Headline**: `24px Bold` (Judul halaman `Asupan hari ini`, `Konfirmasi makanan`)
- **Title**: `16–18px Bold` (Judul kartu, nama kreator)
- **Body**: `14–15px Medium` (Deskripsi, input)
- **Caption / Meta**: `11–13px Medium/SemiBold` (Tanggal, label makro, sumber TKPI 2020)

## 3. Auto-Layout & Scroll Safety
- Seluruh frame scrollable memakai `clip: true` dan `overflow: "vertical"`.
- Teks multi-baris wajib menggunakan `sizingH: "fill"` dan `textAutoResize: "height"` untuk mencegah clipping horizontal.
