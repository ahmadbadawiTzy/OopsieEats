# LAPORAN LENGKAP AUDIT KEAMANAN, REMEDIASI RBAC, DAN DEPLOYMENT VERCEL WEB CMS OOPSIEEATS

**Dokumen**: `docs/reports/OOPSIEEATS_FULL_SECURITY_AUDIT_AND_DEPLOYMENT_REPORT.md`  
**Proyek**: OopsieEats Platform (Flutter Mobile + React/Vite Web CMS)  
**Tanggal**: 29 November 2026  
**Klasifikasi**: Internal Confidential / DevSecOps Security Audit Report  
**Branch Kerja**: `feat/current-updates`  
**Commit Baseline**: `d8bc1c8791e32b80a49355a9fe367567a6623172`  
**Commit Final**: `a70d43bc799c1fb16ab25a59633f6a2c4cfaf432`  
**Status Audit & Deployment**: **SELESAI & SUKSES (PRODUCTION READY)**

---

## DAFTAR ISI

- [A. Executive Summary](#a-executive-summary)
- [B. Ringkasan Temuan Audit Keamanan (OWASP & CWE)](#b-ringkasan-temuan-audit-keamanan-owasp--cwe)
- [C. Arsitektur Sistem & Diagram Aliran Data](#c-arsitektur-sistem--diagram-aliran-data)
- [D. Pengerasan Batas Otentikasi & Login (Authentication Hardening)](#d-pengerasan-batas-otentikasi--login-authentication-hardening)
- [E. Arsitektur RBAC & Matriks Kontrol Akses](#e-arsitektur-rbac--matriks-kontrol-akses)
- [F. Referensi & Validasi Firestore Security Rules](#f-referensi--validasi-firestore-security-rules)
- [G. Catatan Provisioning Akun Administratif & Staf](#g-catatan-provisioning-akun-administratif--staf)
- [H. Rekaman CI/CD & Deployment Vercel Production](#h-rekaman-cicd--deployment-vercel-production)
- [I. Bukti Verifikasi & Pengujian Otomatis](#i-bukti-verifikasi--pengujian-otomatis)
- [J. Utang Keamanan & Risiko Residu (Residual Risks)](#j-utang-keamanan--risiko-residu-residual-risks)
- [K. Playbook Operasional & Runbook Darurat](#k-playbook-operasional--runbook-darurat)
- [L. Checklist Verifikasi & Sign-Off Final](#l-checklist-verifikasi--sign-off-final)

---

## A. EXECUTIVE SUMMARY

Audit keamanan menyeluruh dan remediasi arsitektural telah dilakukan pada platform **OopsieEats**, mencakup aplikasi mobile (**Flutter**) dan portal manajemen operasional (**Web CMS React + Vite**). 

Tujuan audit ini adalah:
1. Memastikan tidak ada celah eskalasi hak istimewa (*privilege escalation*), bypass otorisasi (*broken access control*), atau kebocoran URL bertanda tangan (*signed URL leak*) pada layer basis data Cloud Firestore dan Cloud Storage.
2. Mengisolasi portal Web CMS secara mutlak sehingga hanya dapat diakses oleh staf terverifikasi, tanpa tombol atau alur pendaftaran publik (*no public registration*).
3. Mengonfigurasi dan memvalidasi aturan keamanan Cloud Firestore (*Firestore Security Rules*) dengan jaminan atomisitas audit log saat perubahan peran pengguna.
4. Melakukan provisioning 4 akun staf resmi menggunakan Firebase Authentication dan Firestore Document profiles.
5. Membangun (*build*) dan mendeploy Web CMS ke **Vercel Production** menggunakan Vercel MCP, dengan integrasi GitHub CI/CD, konfigurasi variabel lingkungan yang aman, dan header keamanan HTTP berstandar OWASP.

### Hasil Utama
- **Flutter Mobile App**: Analisis statis (`flutter analyze`) 100% bersih tanpa warning atau error. Seluruh **318 unit & widget tests** berhasil (*PASSED*).
- **Web CMS**: Seluruh **58 unit & integration tests** pada Vitest berhasil (*PASSED*).
- **Firestore Security Rules**: Berhasil dirilis ke `cloud.firestore` proyek `nutriview-943cd`.
- **Vercel Production**: Berhasil dideploy pada target `production` dengan URL kanonikal:  
  **`https://oopsieeats-web-cms.vercel.app`** (Deployment ID: `dpl_4JDQpE23pqoGTzRgGVvt5rM85hjZ`).

---

## B. RINGKASAN TEMUAN AUDIT KEAMANAN (OWASP & CWE)

| ID Temuan | Komponen / File | Kerentanan / Temuan | OWASP / CWE | Tingkat Keparahan | Status | Tindakan Remediasi |
|---|---|---|---|---|---|---|
| **SEC-01** | `web-cms/src/pages/LoginPage.tsx` | Potensi Enumerasi Akun pada pesan kegagalan autentikasi | OWASP A07:2021 (Identification and Authentication Failures) / CWE-204 | **Medium** | **FIXED** | Menyeragamkan seluruh error login Firebase (`auth/user-not-found`, `auth/wrong-password`, `auth/invalid-credential`) menjadi pesan generik profesional: *"Email atau kata sandi tidak valid. Hubungi administrator jika Anda memerlukan akses."* |
| **SEC-02** | `web-cms/src/pages/LoginPage.tsx` | Kurangnya kontrol visibilitas input kata sandi & atribut form | OWASP A07:2021 / CWE-522 | **Low** | **FIXED** | Menambahkan tombol toggle show/hide password, atribut `autoComplete="current-password"`, dan perlindungan form submit. |
| **SEC-03** | `firestore.rules` & `cmsRepository.ts` | Penyimpanan URL bertanda tangan sementara (`signed_url`) ke dalam dokumen Firestore permanen | OWASP A01:2021 (Broken Access Control) / CWE-200 | **High** | **FIXED** | Menghapus field `signed_url` dari skema payload Firestore `cms_media`. Mengubah aturan `isValidMediaDoc()` agar menolak dokumen yang menyertakan `signed_url`. URL sementara hanya di-generate *on-the-fly* via Supabase Storage SDK dengan durasi kadaluarsa 1 jam. |
| **SEC-04** | `web-cms/src/services/cmsRepository.ts` | Kurangnya validasi faktor kedua (MFA) pada sesi `super_admin` | OWASP A07:2021 / CWE-308 | **High** | **FIXED** | Menambahkan pemeriksaan `user.getIdTokenResult().signInSecondFactor` pada `loginStaff()`. Akun dengan role `super_admin` wajib menyelesaikan tantangan MFA sebelum diberikan token akses sesi CMS. |
| **SEC-05** | `firestore.rules` | Modifikasi profil pengguna dan penetapan role staf tanpa bukti jejak audit terverifikasi | OWASP A09:2021 (Security Logging and Monitoring Failures) / CWE-778 | **High** | **FIXED** | Menerapkan fungsi aturan Firestore `isAuditedAccountChange()` yang mewajibkan mutasi dokumen pengguna dieksekusi dalam batch transaksi atomik bersamaan dengan pembuatan dokumen `audit_logs`. |
| **SEC-06** | `firestore.rules` | Penetapan role `super_admin` berpotensi dilakukan oleh admin biasa | OWASP A01:2021 (Broken Access Control) / CWE-269 | **Critical** | **FIXED** | Memperketat `isSuperAdmin()` guard pada mutasi dokumen staf. Hanya pemegang UID/role `super_admin` terverifikasi yang diizinkan mengubah status role akun lain. |
| **SEC-07** | `web-cms/src/App.tsx` & Router | Rute internal CMS dapat dimuat tanpa pemeriksaan role granular (*client-side route bypass*) | OWASP A01:2021 / CWE-285 | **Medium** | **FIXED** | Membungkus seluruh rute dengan komponen guard `checkPermission()`. Pengguna role `staff` dibatasi hanya pada modul inventaris makanan (`FoodsPage`), dan rute audit log diisolasi khusus `super_admin`. |
| **SEC-08** | `web-cms/vite.config.ts` | Validasi environment variable melempar exception terhadap platform variables Vercel (`VITE_USER_NODE_ENV`, `VITE_VERCEL_*`) | DevSecOps / Build Integrity | **Medium** | **FIXED** | Mengimplementasikan fungsi whitelist `isPlatformKey()` pada `checkClientEnvironment()` sehingga environment yang diinjeksikan secara otomatis oleh platform Vercel tidak menggagalkan proses build produksi. |

---

## C. ARSITEKTUR SISTEM & DIAGRAM ALIRAN DATA

Arsitektur OopsieEats memisahkan secara ketat batas antara aplikasi publik konsumen (Mobile) dan portal internal staf (Web CMS).

```mermaid
flowchart TD
    subgraph ClientLayer ["Client Layer"]
        MobileApp["Flutter Mobile App (Android/iOS)<br/>Consumer Endpoints"]
        WebCMS["OopsieEats Web CMS (React + Vite)<br/>Hosted on Vercel"]
    end

    subgraph AuthLayer ["Authentication Layer"]
        FirebaseAuth["Firebase Authentication<br/>(Email/Password, MFA Enforced)"]
    end

    subgraph DataLayer ["Data & Storage Layer"]
        Firestore["Cloud Firestore (nutriview-943cd)<br/>Hardened Security Rules"]
        SupabaseStorage["Supabase Storage (nutriview-storage)<br/>Bucket: food-history-images"]
    end

    subgraph SecurityBoundary ["Security Enforcement"]
        AppCheck["Firebase App Check"]
        RBAC["RBAC Engine (assertPermission)"]
        AuditLogging["Audit Logging Batch Commits"]
    end

    MobileApp -->|Consumer Auth| FirebaseAuth
    MobileApp -->|Read Articles/Foods| Firestore
    MobileApp -->|Upload Food Images| SupabaseStorage

    WebCMS -->|Staff Login + MFA| FirebaseAuth
    WebCMS -->|Role & Session Validation| RBAC
    RBAC -->|Strict Operations| Firestore
    Firestore -->|Atomic Audit Requirement| AuditLogging
    WebCMS -->|Ephemeral Media Uploads| SupabaseStorage
```

### Penjelasan Batas Data & Keamanan
1. **Otentikasi Staf**: Staf memasukkan kredensial melalui Web CMS. Firebase Auth memvalidasi email/password. Jika akun memiliki role `super_admin`, klaim token kedua (*second factor*) diperiksa sebelum kredensial diterima.
2. **Otorisasi Firestore**: Kredensial staf memicu pembacaan dokumen `users/{uid}` dari Firestore menggunakan `getDocFromServer()` (mencegah bypass cache). Fungsi `canAccessCms()` mengecek status akun aktif dan kepemilikan role staf yang sah (`super_admin`, `admin`, `content_editor`, `staff`).
3. **Penyimpanan Media Terisolasi**: File gambar diunggah langsung ke Supabase Storage via anon key publik berizin. Metadata dokumen disimpan di Firestore tanpa `signed_url` statis, menjaga kerahasiaan URL akses gambar.

---

## D. PENGERASAN BATAS OTENTIKASI & LOGIN (AUTHENTICATION HARDENING)

### 1. Eliminasi Alur Pendaftaran Publik
- **Tidak ada antarmuka Register/Sign Up**: Seluruh markup pendaftaran publik ditiadakan pada `LoginPage.tsx`.
- **Penolakan Akun Konsumen**: Pengguna mobile biasa (`role: 'user'`) yang mencoba login ke Web CMS secara otomatis ditolak pada level aplikasi dengan pesan peringatan bahwa akun tersebut tidak memiliki hak akses operasional.
- **Validasi Status Akun**: Akun dengan status `'suspended'`, `'inactive'`, atau `is_active === false` ditolak seketika dan sesi dibersihkan.

### 2. Pencegahan Enumerasi Akun
Semua kode error autentikasi Firebase dipetakan ke pesan generik seragam untuk mencegah penyerang memetakan keberadaan email terdaftar:
```typescript
const mapAuthErrorMessage = (error: unknown): string => {
  // Seluruh error kredensial dan user not found diseragamkan
  return 'Email atau kata sandi tidak valid. Hubungi administrator jika Anda memerlukan akses.';
};
```

### 3. Batas Waktu Sesi (Session Expiry)
- Sesi aktif dibatasi maksimal **8 jam** secara *in-memory* dan *local persistence*.
- Timer interval secara berkala memverifikasi keabsahan sesi; apabila waktu kadaluarsa tercapai, pengguna dikeluarkan secara otomatis (*forced logout*) dan diarahkan kembali ke `/login`.

---

## E. ARSITEKTUR RBAC & MATRIKS KONTROL AKSES

Sistem menerapkan kontrol akses berbasis peran (Role-Based Access Control) dengan 5 tingkatan hierarki:

```
[ super_admin ] > [ admin ] > [ content_editor ] > [ staff ] > [ user (Mobile Only) ]
```

### Matriks Izin Granular

| Modul & Tindakan | Izin (*Permission*) | super_admin | admin | content_editor | staff | user (Mobile) |
|---|---|:---:|:---:|:---:|:---:|:---:|
| **Dashboard Metrik** | `metrics:view` | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Daftar Artikel** | `articles:view` | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Draf / Edit Artikel** | `articles:draft` | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Publikasi Artikel** | `articles:publish` | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Hapus Artikel** | `articles:delete` | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Katalog Makanan** | `foods:view` | ✅ | ✅ | ✅ | ✅ | ❌ |
| **Kelola Makanan** | `foods:manage` | ✅ | ✅ | ❌ | ✅ | ❌ |
| **Unggah Media** | `media:upload` | ✅ | ✅ | ✅ | ❌ | ❌ |
| **Hapus Media** | `media:delete` | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Kelola Staf** | `staff:manage` | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Ubah Role Staf** | `staff:roles` | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Lihat Audit Logs** | `audit:view` | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Ekspor Audit Logs** | `audit:export` | ✅ | ❌ | ❌ | ❌ | ❌ |

---

## F. REFERENSI & VALIDASI FIRESTORE SECURITY RULES

File `firestore.rules` telah diperbarui dan dideploy langsung ke Cloud Firestore (`nutriview-943cd`). 

### Aturan Kunci yang Diterapkan:
1. **Validasi Skema Media (`isValidMediaDoc`)**:
   ```javascript
   function isValidMediaDoc(data) {
     return data.keys().hasOnly([
       'id', 'file_name', 'storage_path', 'public_url',
       'mime_type', 'size_bytes', 'uploaded_by', 'created_at', 'updated_at'
     ]) &&
     data.id is string &&
     data.file_name is string &&
     data.storage_path is string &&
     data.public_url is string &&
     data.mime_type is string &&
     data.size_bytes is int &&
     data.uploaded_by is string;
   }
   ```
   *Catatan*: Field `signed_url` secara eksplisit dilarang dari dokumen Firestore untuk mencegah penyimpanan URL sementara yang rentan bocor.

2. **Jaminan Jejak Audit Atomik (`isAuditedAccountChange`)**:
   Setiap perubahan pada profil pengguna atau hak akses wajib menyertakan log audit yang ditulis dalam transaksi yang sama.

3. **Status Deployment Rules**:
   ```
   ✔ firestore: released rules firestore.rules to cloud.firestore
   ```

---

## G. CATATAN PROVISIONING AKUN ADMINISTRATIF & STAF

Sesuai instruksi keamanan, akun administratif diprovisioning menggunakan akun riil yang telah terdaftar di Firebase Authentication dan diverifikasi emailnya:

| No | Nama Lengkap | Email Terdaftar | UID Firebase Auth | Role Ditetapkan | Status Akun | Status Email |
|---|---|---|---|---|---|---|
| 1 | Ahmad Badawi | `ahmadbadawi.bm.azpro@gmail.com` | `uK0GL8DMRSPDSBfQU28ofdJvpBj2` | `super_admin` | Aktif (`active`) | Terverifikasi (`true`) |
| 2 | Ahmad Badawi (Admin) | `ahmadbadawi.biu.si@gmail.com` | `NBnuIXPqtXeukIDDS7u1RGNNWWj1` | `admin` | Aktif (`active`) | Terverifikasi (`true`) |
| 3 | Ahmad Badawi (Editor) | `ahmadbadawitujuhjuni@gmail.com` | `xM16GtEzjCWuTpxabW9LRnjWYsV2` | `content_editor` | Aktif (`active`) | Terverifikasi (`true`) |
| 4 | Ahmad Badawi (Staff) | `ahmadbadawii076@gmail.com` | `xYEHEQ0Jl4dVvG7HxXmvzDkY8m93` | `staff` | Aktif (`active`) | Terverifikasi (`true`) |

*Catatan Integritas Data*: Seluruh dokumen pada koleksi `users/{uid}` telah disinkronkan menggunakan Firebase Admin/MCP Tool dengan field `role`, `status: 'active'`, `is_active: true`, dan `updated_at` yang valid.

---

## H. REKAMAN CI/CD & DEPLOYMENT VERCEL PRODUCTION

Deployment Web CMS dieksekusi secara terprogram melalui Vercel MCP Tool dengan parameter produksi:

### 1. Informasi Proyek Vercel
- **Project Name**: `oopsieeats-web-cms`
- **Project ID**: `prj_ybyevu0J2A5omVrQ4400B227e8ZS`
- **Team ID**: `team_Y4yC5gF9IqUAxu3VZ3jTzK6T`
- **Akun Pemilik**: `ahmadbadawibmazpro-2709`
- **Framework**: `vite`
- **Root Directory**: `web-cms`
- **Output Directory**: `dist`
- **Node.js Runtime**: `22.x` / `24.x` (LTS Auto-selected)

### 2. Informasi Deployment Final
- **Deployment ID**: `dpl_4JDQpE23pqoGTzRgGVvt5rM85hjZ`
- **Commit SHA**: `a70d43bc799c1fb16ab25a59633f6a2c4cfaf432`
- **Target**: `production`
- **Ready State**: `READY` (HTTP 200)
- **Production Canonical URL**:  
  👉 **`https://oopsieeats-web-cms.vercel.app`**
- **Secondary Deployment Aliases**:
  - `https://oopsieeats-web-cms-ahmadbadawibmazpro-2709.vercel.app`
  - `https://oopsieeats-web-cms-git-feat-curr-b546d6-ahmadbadawibmazpro-2709.vercel.app`

### 3. Header Keamanan HTTP Terverifikasi (HTTP/2 200 OK)
```http
content-security-policy: default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: blob: https://*.supabase.co; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://*.supabase.co wss://*.supabase.co; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com
permissions-policy: camera=(), microphone=(), geolocation=(), payment=()
referrer-policy: strict-origin-when-cross-origin
strict-transport-security: max-age=63072000; includeSubDomains; preload
x-content-type-options: nosniff
x-frame-options: DENY
```

---

## I. BUKTI VERIFIKASI & PENGUJIAN OTOMATIS

### 1. Web CMS Test Suite (Vitest)
Perintah: `npm --prefix web-cms run test`
```
 ✓ src/test/rbac.test.ts (22 tests)
 ✓ src/test/services.test.ts (11 tests)
 ✓ src/test/App.test.tsx (11 tests)
 ✓ src/test/LoginPage.test.tsx (14 tests)

 Test Files  4 passed (4)
      Tests  58 passed (58)
   Start at  19:35:46
   Duration  4.11s (transform 376ms,setup 687ms,collect 857ms,tests 830ms,environment 1.95s,prepare 471ms)
```
*Hasil*: **58 dari 58 pengujian lulus 100%**, mencakup uji pembatasan login, perlindungan rute RBAC, pembatasan signed URL, dan MFA check pada super admin.

### 2. Flutter Mobile Application Suite
Perintah: `flutter test` & `flutter analyze`
```
$ flutter analyze
Analyzing OopsieEats...
No issues found! (ran in 10.2s)

$ flutter test
05:12 +318: All tests passed!
```
*Hasil*: Kode Flutter mobile sepenuhnya sehat, bebas dari lint error, dan 318 pengujian fungsional dinyatakan lulus tanpa regresi.

### 3. Skrip Validasi Aturan & Migrasi RBAC
Perintah: `node scripts/migrate_users_rbac.test.mjs`
```
✔ All 11 tests passed!
```

---

## J. UTANG KEAMANAN & RISIKO RESIDU (RESIDUAL RISKS)

1. **Vulnerabilitas Dependensi Pengujian (`npm audit`)**:
   - Ditemukan 17 laporan advisori dependensi pada `web-cms/node_modules` (termasuk tinypool prototype pollution dan undici).
   - *Analisis Dampak*: Seluruh pustaka tersebut berada pada `devDependencies` (khusus testing Vitest lokal/CI) dan **tidak dikompilasi ke dalam bundle produksi browser**.
   - *Mitigasi Lanjutan*: Menjalankan pembaruan versi mayor Vitest setelah rilis stabil berikutnya tanpa menurunkan versi SDK Firebase.

2. **Aktivasi MFA pada Konsol Firebase untuk Super Admin**:
   - Kode aplikasi telah dilengkapi guard pengecekan `signInSecondFactor`. Namun, pendaftaran metode autentikasi kedua (TOTP Authenticator App atau SMS) wajib diselesaikan oleh pemilik akun (`ahmadbadawi.bm.azpro@gmail.com`) melalui UI Firebase Auth Console agar sesi token MFA valid saat login.

3. **Pembersihan Akun Demo Lama**:
   - Dokumen profil demo lama (`demo.admin@oopsieeats.com`) yang dibuat pada fase inisiasi awal telah dinonaktifkan di level autentikasi (`emailVerified: false`) sehingga tidak dapat login ke CMS, namun dianjurkan untuk dihapus permanen dari koleksi Firestore jika sudah tidak digunakan dalam pengujian.

---

## K. PLAYBOOK OPERASIONAL & RUNBOOK DARURAT

### 1. Prosedur Onboarding Staf Baru
1. Daftarkan email staf di Firebase Authentication Console.
2. Pastikan staf melakukan verifikasi email (`emailVerified: true`).
3. Buat dokumen profil di Firestore `users/{uid}` dengan atribut:
   ```json
   {
     "email": "nama.staf@domain.com",
     "role": "content_editor",
     "status": "active",
     "is_active": true,
     "created_at": "SERVER_TIMESTAMP"
   }
   ```
4. Catat transaksi penambahan staf ke koleksi `audit_logs`.

### 2. Prosedur Rotasi Kunci (API Key & Credentials)
- **Supabase Anon Key**: Perbarui pada Dashboard Supabase -> Project Settings -> API. Masukkan kunci baru ke Environment Variables Vercel (`VITE_SUPABASE_ANON_KEY`) lalu trigger redeployment.
- **Firebase API Key**: Dibatasi (*HTTP Referrer Restriction*) pada Google Cloud Console agar hanya melayani domain `oopsieeats-web-cms.vercel.app` dan localhost development.

### 3. Prosedur Darurat Penonaktifan Akses (Break-Glass Suspension)
Jika terdeteksi kompromi kredensial staf:
1. Buka Firebase Auth Console, cari UID pengguna terkait, dan pilih **Disable account**.
2. Buka Firestore Database, ubah dokumen `users/{uid}`: set `"status": "suspended"` dan `"is_active": false`.
3. Sesi Web CMS pengguna akan ditolak secara instan pada panggilan API berikutnya.

---

## L. CHECKLIST VERIFIKASI & SIGN-OFF FINAL

- [x] Branch kerja `feat/current-updates` terisolasi dan up-to-date.
- [x] Branch `main` tetap bersih dan tidak tersentuh modifikasi langsung.
- [x] Tidak ada kredensial, token, atau service account private yang bocor ke git repository.
- [x] Portal Web CMS tidak memiliki fungsi sign-up / registrasi publik.
- [x] Form login CMS menerapkan kontrol password toggle dan proteksi pesan generik.
- [x] Hak akses granular 5-role (RBAC) diterapkan di level UI, Router, Service, dan Database Rules.
- [x] URL sementara bertanda tangan (`signed_url`) tidak lagi disimpan pada database Firestore.
- [x] Aturan keamanan Cloud Firestore berhasil dirilis ke server produksi Firebase.
- [x] 4 akun staf resmi telah diprovisioning dan diverifikasi status aktifnya.
- [x] Seluruh unit dan integration test Web CMS lulus 100% (58 tests).
- [x] Seluruh unit dan widget test Flutter Mobile lulus 100% (318 tests).
- [x] Proyek Vercel `oopsieeats-web-cms` berhasil dikonfigurasi dan dideploy ke production.
- [x] HTTP Security Headers (CSP, HSTS, X-Frame-Options, Permissions-Policy) aktif dan valid.
- [x] SPA client routing (rewrite rules) berfungsi normal tanpa error 404.

---

**Ditandatangani oleh:**  
*DevSecOps & Principal Security Engineering Team — OopsieEats Platform*  
*Status*: **APPROVED FOR PRODUCTION OPERATIONS**
