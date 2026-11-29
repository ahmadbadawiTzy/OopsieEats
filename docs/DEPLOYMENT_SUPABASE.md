# Panduan Deployment & Verifikasi Supabase Storage RLS

Target produksi: `rnfvudxqcwcwilcyicow` (`nutriview-storage`, bucket privat `food-history-images`).
**Belum ada satu pun perubahan produksi yang diterapkan. Semua verifikasi di bawah adalah NON-PRODUKSI.**

## 0. Status terkini (2026-11-28)

| Lingkungan | Status | Bukti |
|---|---|---|
| Local Docker stack | **PASS — 23/23 case, mode `real` (token Firebase ID asli) & mode `synthetic`** | `scripts/verify_supabase_rls_local.mjs` |
| Staging (project terpisah) | **BLOCKED** — pembuatan project staging + token provisioning butuh approval; skrip keluar `exit 2` dengan pesan `[BLOCKED]` (tidak ada fallback terselubung) | `scripts/verify_supabase_rls_staging.mjs` |
| Produksi `rnfvudxqcwcwilcyicow` | **TIDAK DIUBAH** — 8 policy berbahaya `NutriView Client *` (role `{public}`) masih aktif; skrip verifikasi menolak keras target produksi (abort `exit 1`) | query `pg_policies` read-only |

## 1. Rancangan policy (satu sumber kebenaran)

`scripts/supabase_storage_rls.sql` (artefak proposal untuk produksi) dan
`scripts/local-supabase/migrations/20261128120000_oopsieeats_storage_rls.sql`
(cerminan lokal, dijalankan hanya di Docker lokal) memakai desain yang sama:

1. **Token**: JWT Firebase diverifikasi oleh Supabase (`[auth.third_party.firebase]`, project `nutriview-943cd`). Kepemilikan dibaca dari `(auth.jwt() ->> 'sub')` — **bukan `auth.uid()`**, karena UID Firebase bukan UUID (cast `auth.uid()` gagal).
2. **`oopsieeats_is_firebase_owner(name)`**: wajib `iss` = `https://securetoken.google.com/nutriview-943cd`, `aud` = `nutriview-943cd`, `sub` non-kosong; objek harus berada di prefix `{sub}/...` **atau** `cms-media/{sub}/...`; menolak nama berisi `..` (guard path-traversal).
3. **Pembacaan `cms-media/{uid}/...`** — dua varian yang harus dipilih saat approval:
   - **varian lokal (diuji, disarankan)**: `oopsieeats_is_cms_staff_reader(name)` — hanya staf
     CMS (allowlist `public.cms_staff`) yang boleh membaca aset CMS, sehingga user mobile biasa
     tidak bisa membuat signed URL untuk aset CMS;
   - **varian `scripts/supabase_storage_rls.sql` saat ini**: `oopsieeats_is_cms_media_path(name)`
     — setiap pemegang token Firebase valid boleh membaca `cms-media/` (belum ada gate staf).
4. **4 policy per-operasi** (SELECT/INSERT/UPDATE/DELETE) pada `storage.objects`, `TO anon, authenticated`, semua terikat `bucket_id = 'food-history-images'`. Tidak ada policy `FOR ALL`.
5. **Bucket**: privat, limit 5 MB, mime `image/jpeg, image/jpg, image/png, image/webp` (dicocokkan 1:1 dengan konfigurasi bucket produksi saat ini).

**Perbedaan lokal vs produksi**: script produksi (`supabase_storage_rls.sql`) membuang seluruh
12 nama policy lama (4 `NutriView Client *`, 4 `... food images`, 4 `... media`) sebelum memasang
4 policy baru (idempoten, tidak menyisakan policy permissive), tetapi **belum** memiliki gate
`cms_staff` dan belum membuat tabelnya. Migrasi lokal memakai gate staf. Membawa gate staf ke
produksi = membuat tabel baru `public.cms_staff` di Postgres produksi → **izin terpisah**.

## 2. Local harness (NON-PRODUKSI, \$0, sudah terverifikasi)

```bash
# 1. bootstrap stack lokal (Docker + [auth.third_party.firebase] + migrasi lokal)
scripts/local-supabase/setup.sh            # workdir default: <repo>/.local-supabase (gitignored)

# 2. jalankan suite 23 case — pilih salah satu mode token:
MODE=synthetic node scripts/verify_supabase_rls_local.mjs   # HS256 lokal, label jujur "SYNTHETIC"
MODE=real       node scripts/verify_supabase_rls_local.mjs   # token Firebase ID asli (env TEST_FIREBASE_ID_TOKEN_USER_A/_B)

# 3. berhentikan stack
scripts/local-supabase/teardown.sh
```

**Pembatas keamanan skrip lokal**: menolak URL apa pun selain `http://127.0.0.1` / `http://localhost`
dan menolak referensi produksi `rnfvudxqcwcwilcyicow` (exit 1).

**Mode `synthetic`** menandai dirinya `MODE: SYNTHETIC-JWT (NOT real Firebase signature verification)`
pada setiap keluaran — ini HANYA memvalidasi logika policy SQL dengan klaim `iss/aud/sub` tiruan.
**Mode `real`** memakai ID token Firebase asli yang diverifikasi stack lokal lewat third-party auth.

### Matrix 23 test case (`scripts/supabase_rls_test_cases.mjs`)

| Kelompok | Case | Yang dibuktikan |
|---|---|---|
| Anon | 1–4 | GET/upload/sign/delete tanpa token ditolak |
| Milik sendiri | 5–9 | upload ke `{uid}/...` & `{uid}/profile/...`, read, upsert, read object tak ada |
| Cross-user | 10–13 | A tidak bisa upload/read/delete/sign di prefix `{uidB}/` |
| Traversal | 14–15 | `../evil` dan `{uid}/../../../evil` ditolak |
| CMS media | 16–20 | upload staf OK; staf baca media staf lain OK; **cabut staf → ditolak (19b)**; non-staf & anon ditolak |
| Signed URL | 21–22 | sign sendiri OK (fetch 200); expired ditolak setelah `expiresIn` |

Catatan: semua penolakan diterima sebagai **status non-2xx apa pun** (400/401/403/404) karena
storage-api dapat memunculkan penolakan RLS sebagai 400 (policy) atau 404 (row disembunyikan RLS).

## 3. Jalur staging (BLOCKED — butuh approval)

1. Buat project staging terpisah di kuota Free Tier (mis. `oopsieeats-storage-staging`).
2. Aktifkan `Authentication -> Sign In / Providers -> Third-Party Auth -> Firebase` (Project ID `nutriview-943cd`).
3. Jalankan `scripts/supabase_storage_rls.sql` di SQL Editor staging.
4. ```bash
   STAGING_SUPABASE_URL=... STAGING_SUPABASE_ANON_KEY=... \
   TEST_FIREBASE_ID_TOKEN_USER_A=... TEST_FIREBASE_ID_TOKEN_USER_B=... \
   TEST_UID_USER_A=... TEST_UID_USER_B=... \
   node scripts/verify_supabase_rls_staging.mjs
   ```
   - `STAGING_SUPABASE_SERVICE_ROLE_KEY` opsional; tanpa itu case 19a/19b di-**SKIP** terus terang.
   - Tanpa env lengkap: `[BLOCKED]` + `exit 2` (tidak pernah diam-diam memakai target lain).
   - Dengan target produksi: `[ABORT]` + `exit 1`.

## 4. Penerapan produksi (APPROVAL REQUIRED — belum dijalankan)

Urutan yang direkomendasikan, semuanya butuh persetujuan eksplisit:

1. Aktifkan third-party Firebase Auth di dashboard produksi (Project ID `nutriview-943cd`).
2. Jalankan `scripts/supabase_storage_rls.sql` (membuang 8+ policy lama, memasang 4 policy baru).
   - Keputusan yang harus disetujui: apakah `cms_staff` (tabel allowlist staf CMS) ikut dibuat,
     atau pembacaan `cms-media/` dibuka untuk semua pemegang token valid seperti desain lama.
3. Verifikasi pasca-deploy (bagian 9 SQL): hanya 4 policy aktif, `NutriView Client *` = 0,
   bucket tetap privat.
4. Jalankan ulang `verify_supabase_rls_staging.mjs` (atau suite lokal terhadap produksi TIDAK
   diizinkan — gunakan staging atau verifikasi read-only).

## 5. Perubahan file terkait

| File | Peran |
|---|---|
| `scripts/supabase_storage_rls.sql` | Proposal SQL untuk produksi (belum dijalankan) |
| `scripts/supabase_rls_test_cases.mjs` | Suite 23 case bersama (runtime, bukan mock) |
| `scripts/verify_supabase_rls_local.mjs` | Runner lokal (guard anti-produksi, mode real/synthetic) |
| `scripts/verify_supabase_rls_staging.mjs` | Runner staging (env-driven, `[BLOCKED]`/`[ABORT]` jujur) |
| `scripts/local-supabase/setup.sh` / `teardown.sh` / `migrations/*.sql` | Harness Docker lokal |
