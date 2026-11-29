# Audit Keamanan OopsieEats (Mobile, Web CMS, Firebase, Supabase)

Tanggal Audit & Verifikasi: 28 November 2026  
Scope: `frontend/`, `web-cms/`, `firestore.rules`, `scripts/supabase_storage_rls.sql`, `scripts/migrate_rbac_roles_and_status.js`, `scripts/test_firestore_rules_emulator.mjs`.

## 1. Perbaikan Keamanan Lokal yang Telah Diverifikasi

1. **Firestore Security Rules (`firestore.rules`):**
   - Diuji langsung pada **Firebase Firestore Emulator** (`127.0.0.1:8080`, JDK 25 terisolasi via `/home/ahmadbadawi/Android/jbr`): **17/17 tests PASSED**.
   - Validasi ketat: `foods.is_active == true` untuk user biasa (selaras dengan filter `.where('is_active', isEqualTo: true)` di `food_repository.dart`), validasi elemen `meals.items[]`, schema validation (`hasOnly`, tipe, rentang) pada seluruh 6 koleksi CMS, proteksi `deleted_at`/`updated_by` dari user biasa, pembatasan `cms_media` delete ke pemilik (`uploaded_by == request.auth.uid`).
   - **Klasifikasi Activity Log (`cms_audit_logs` — Spark Tier \$0):** Diklasifikasikan sebagai **user-submitted activity log** (bukan *fully trusted security audit trail*). Server rules memverifikasi `performed_by == request.auth.uid`, `actor_role == getUserData().role`, `created_at == request.time` (wajib `serverTimestamp()`), dan `allow update, delete: if false` (immutable). Namun tanpa backend tepercaya (Cloud Functions pada Blaze Tier), Firestore Rules tidak dapat membuktikan bahwa peristiwa bisnis yang dilaporkan klien benar-benar terjadi. *(Upgrade ke Blaze Tier + Cloud Functions bersifat opsional dan tidak dijalankan otomatis).*
2. **Supabase Private Storage (`scripts/supabase_storage_rls.sql` & `web-cms/src/core/supabase.ts`):**
   - Bucket `food-history-images` privat (`5 MB`, `jpeg/jpg/png/webp`).
   - 0 pola `/object/public/`, 0 `service_role` key di klien; seluruh akses memakai `createSignedUrl` (TTL 1 jam + auto-refresh) dengan Firebase JWT `accessToken` bridge.
   - `deleteMedia` menolak penghapusan lintas-pemilik (`FORBIDDEN_OWNERSHIP`), selaras dengan RLS `oopsieeats_is_firebase_owner`.
   - `scripts/supabase_storage_rls.sql` idempoten: menghapus seluruh 12 policy lama/transisi (termasuk 4 `NutriView Client *`) dan menambahkan guard `object_name NOT LIKE '%..%'`.
3. **Web CMS Production Default (`web-cms/src/main.tsx`):**
   - Production build selalu menggunakan `FirebaseCmsDataService` secara default, mencegah data in-memory tampil di produksi.

## 2. Blocker Live & Pengujian yang Belum Dapat Dijalankan Secara Lokal

- **Firestore Rules Produksi (`nutriview-943cd`):** Belum di-deploy (menunggu persetujuan & migrasi RBAC).
- **Supabase RLS Produksi (`rnfvudxqcwcwilcyicow`):** 4 policy permisif `NutriView Client *` masih aktif; Third-Party Auth Firebase wajib diaktifkan sebelum SQL dijalankan. Uji runtime non-prod terblokir karena `supabase` CLI / instance staging belum tersedia.
- **Migrasi RBAC Live:** `firebase-admin` & `GOOGLE_APPLICATION_CREDENTIALS` belum tersedia di lokal (unit test offline 3/3 lulus).
- **Physical Device & Play Console:** Belum diuji pada perangkat Android fisik dan belum dicek manual di Play Console.
