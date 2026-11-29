# Matriks Role & Permission OopsieEats (RBAC)

## 1. Pemisahan Role dan Account Status

- **Role (`role`):** `'user' | 'super_admin' | 'admin' | 'content_editor'`
- **Account Status (`status`):** `'pending_profile' | 'active' | 'suspended' | 'deleted'`
- **Dual-Write Compatibility:** `is_active = (status == 'active' || status == 'pending_profile')`.

## 2. Matriks Akses Produk & Modul

| Kemampuan / Modul | `user` (Mobile) | `content_editor` (Web) | `admin` (Web) | `super_admin` (Web) |
| :--- | :---: | :---: | :---: | :---: |
| Aplikasi Mobile (Scan, Meals, Dashboard, Profile) | Ya (data sendiri) | - | - | - |
| Login ke Web CMS | Ditolak | Ya | Ya | Ya |
| Dashboard Ringkasan CMS | Tidak | Ya | Ya | Ya |
| User Management (Lihat & Suspend/Aktifkan `user`) | Tidak | Tidak | Ya (khusus `role: user`) | Ya (semua akun) |
| Ubah Role / Permission / Kelola Staf | Tidak | Tidak | Tidak | Ya |
| Food Management (CRUD + Atwater Validator) | Baca (aktif) | Baca | Ya | Ya |
| Artikel: Buat Draft & Kirim Review (`draft`/`in_review`) | Baca (`published`) | Ya | Ya | Ya |
| Artikel: Publish / Unpublish (`published`) | Tidak | Hanya jika punya `articles:publish` | Ya | Ya |
| Artikel: Archive & Delete | Tidak | Tidak | Ya | Ya |
| Kategori Artikel (`cms_categories`) | Baca | Buat/Edit | Penuh | Penuh |
| Pengumuman (`cms_announcements`) | Baca (`is_active`) | Tidak | Penuh | Penuh |
| Media Management (`cms-media/{uid}/...`) | Tidak | Upload & Lihat | Penuh | Penuh |
| System Config (`cms_config`) | Tidak | Baca | Baca | Penuh |
| Immutable Audit Log (`cms_audit_logs`) | Tidak | Tulis (aksi sendiri) | Baca & Tulis | Baca & Tulis |
