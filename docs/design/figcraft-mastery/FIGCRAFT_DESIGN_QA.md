# FigCraft Design QA & Visual Inspection

Tanggal: 2026-12-03

## 1. Checklist Visual QA (Wajib Sebelum Selesai)
1. **Render Aktual**: Panggil `screenshot(ids: [frameId])` — jangan pernah menganggap response JSON `ok: true` berarti visualnya sudah rapi.
2. **Kontras & Aksesibilitas**: Pastikan teks pada tombol/kartu memenuhi kontras WCAG (misal teks `#111111` di atas `#CCFF00`, bukan `#FFFFFF`).
3. **Clipping & Overflow**: Periksa apakah ada teks terpotong atau elemen keluar dari batas `390x844`.
4. **Spacing & Alignment**: Pastikan `padding` dan `gap` konsisten (kelipatan 4px/8px).
5. **Iterasi Perbaikan**: Jika ditemukan cacat, perbaiki dengan `set_properties`, lalu panggil `screenshot` ulang untuk memverifikasi perbaikan.
