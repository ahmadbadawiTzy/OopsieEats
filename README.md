# OopsieEats

[![Flutter](https://img.shields.io/badge/Flutter-3.x-02569B?logo=flutter)](https://flutter.dev)
[![Dart](https://img.shields.io/badge/Dart-%5E3.13.4-0175C2?logo=dart)](https://dart.dev)
[![Android Target SDK](https://img.shields.io/badge/Android%20Target%20SDK-36-3DDC84?logo=android)](https://developer.android.com)
[![Web CMS](https://img.shields.io/badge/Web%20CMS-React%2018%20%2B%20Vite-61DAFB?logo=react)](web-cms/README.md)
[![Firebase](https://img.shields.io/badge/Backend-Firebase%20%2B%20Firestore-FFCA28?logo=firebase)](https://firebase.google.com)
[![Supabase](https://img.shields.io/badge/Storage-Supabase%20Private%20Bucket-3ECF8E?logo=supabase)](https://supabase.com)

**OopsieEats** (`com.oopsieeats.app`, versi `1.0.1+2003`) adalah platform pelacakan nutrisi dan pengenalan makanan berbasis AI yang terdiri dari dua produk terpisah dengan satu backend serverless bersama (**Firebase + Supabase**):

1. **OopsieEats Mobile (`frontend/`)**: Aplikasi Flutter *consumer-only* untuk deteksi makanan *on-device* (YOLO26n TFLite), perhitungan kebutuhan kalori harian, pencatatan riwayat makan, dan edukasi gizi.
2. **OopsieEats Web CMS (`web-cms/`)**: Panel web React + TypeScript (Vite) khusus staf (`super_admin`, `admin`, `content_editor`) berbasis RBAC untuk mengelola pengguna, katalog pangan, artikel edukasi, media, akses staf, dan audit log.

> [!NOTE] **Penyangkalan Medis (Disclaimer)**  
> Nilai gizi, kebutuhan kalori, dan rekomendasi yang ditampilkan oleh OopsieEats merupakan estimasi algoritmik untuk pemantauan gaya hidup sehat umum dan **tidak menggantikan saran medis, diagnosis klinis, atau konsultasi ahli gizi profesional**.

---

## Fitur Utama

### Aplikasi Mobile (`frontend/`)
- **Onboarding Interaktif**: Pengenalan alur dan fitur aplikasi dengan aset ilustrasi lokal.
- **Autentikasi & Sesi Terenkripsi**: Login dan registrasi menggunakan Email/Password serta Google Sign-In (OAuth 2.0) dengan penyimpanan metadata sesi terenkripsi via `flutter_secure_storage`.
- **Complete Profile Guard & Biodata**: Memastikan pengguna melengkapi profil fisik (tanggal lahir untuk perhitungan usia dinamis, tinggi, berat badan, tingkat aktivitas, dan target berat) sebelum mengakses fitur inti.
- **AI Food Scanning On-Device**: Deteksi citra makanan secara lokal untuk 29 kelas makanan menggunakan model YOLO26n TFLite, disertai konfirmasi gramasi porsi *human-in-the-loop*.
- **Mesin Kalkulasi Gizi**: Perhitungan BMR/TDEE berbasis formula Mifflin-St Jeor dan validasi energi makronutrien dengan rumus Atwater: $(4 \times P) + (4 \times C) + (9 \times F)$.
- **Dashboard Nutrisi**: Ringkasan progres kalori harian, pembagian makronutrien (protein, karbohidrat, lemak), kalender terpadu, dan asupan terkini.
- **Riwayat Makan & Foto Privat**: Daftar catatan makan kronologis dengan detail porsi serta foto inspeksi terproteksi melalui *signed URL* dari Supabase Storage.
- **Artikel Edukasi**: Pembaca artikel gizi yang dikelola melalui Web CMS.
- **Profil & Penghapusan Akun Mandiri**: Pengaturan profil, unggah foto profil kustom, serta alur penghapusan akun *self-service* yang terhubung ke Edge Function backend dan halaman web publik.
- **Ketahanan Offline**: Mendukung cache lokal Cloud Firestore dan fallback katalog pangan lokal dari `frontend/assets/data/seed_foods.json`.

### Web CMS (`web-cms/`)
- **6 Modul Terpisah dengan Lazy Loading & RBAC Guard**:
  - `Dashboard`: Ringkasan operasional CMS.
  - `Users`: Pengelolaan data dan status akun pengguna.
  - `Foods`: Pengelolaan katalog pangan.
  - `Content`: Editor artikel edukasi berbasis **TipTap** dengan sanitasi HTML **DOMPurify** dan validasi **Zod**.
  - `Media`: Pengelolaan media dan akses *signed URL* via Edge Function `cms-media-access`.
  - `Staff Access`: Pengelolaan akses staf dan pembacaan audit log.

---

## Technology Stack

### Mobile (`frontend/`)
| Kategori | Teknologi / Paket | Versi (`pubspec.yaml`) | Peran |
| --- | --- | --- | --- |
| Framework | Flutter | 3.x | Aplikasi mobile multiplatform |
| Bahasa | Dart SDK | `^3.13.4` | Bahasa utama mobile |
| State Management | `provider` | `^6.1.2` | State reaktif berbasis `ChangeNotifier` |
| Computer Vision | `tflite_flutter` | `^0.12.1` | Runtime inferensi TFLite *on-device* |
| Pemrosesan Citra | `image` | `^4.12.0` | Decode, letterbox, resize, kompresi JPEG |
| Kamera & Galeri | `image_picker` | `^1.1.2` | Pengambilan foto dari kamera/galeri |
| Firebase Core | `firebase_core` | `^5.1.0` | Inisialisasi Firebase SDK |
| Autentikasi | `firebase_auth` | `^7.0.1` | Autentikasi email/password & sesi |
| Google OAuth | `google_sign_in` | `^7.2.0` | Login Google OAuth 2.0 |
| Database | `cloud_firestore` | `^7.1.0` | Basis data NoSQL & persistensi offline |
| Storage Client | `supabase_flutter` | `^2.18.3` | Akses storage & Edge Functions Supabase |
| Penyimpanan Aman | `flutter_secure_storage` | `^9.2.2` | Penyimpanan sesi terenkripsi lokal |
| Lokalisasi | `intl` | `^0.19.0` | Pemformatan tanggal & angka |
| Testing | `flutter_test`, `mocktail` | `^1.0.4` | Pengujian unit & widget |

### Web CMS (`web-cms/`)
| Kategori | Teknologi / Paket | Versi (`package.json`) | Peran |
| --- | --- | --- | --- |
| UI Framework | `react`, `react-dom` | `^18.3.1` | Antarmuka SPA |
| Bahasa | `typescript` | `^5.6.2` | Pengetikan statis |
| Bundler | `vite` | `^5.4.8` | Dev server & build produksi |
| Firebase SDK | `firebase` | `^10.14.1` | Auth & Cloud Firestore staf CMS |
| Supabase SDK | `@supabase/supabase-js` | `^2.45.4` | Integrasi Edge Functions & signed media |
| Rich Text Editor | `@tiptap/*` | `^2.27.3` | Editor konten artikel editorial |
| Sanitasi & Validasi | `dompurify`, `zod` | `^3.5.1`, `^3.25.76` | Sanitasi HTML & validasi skema runtime |
| Ikon | `lucide-react` | `^0.446.0` | Ikonografi UI |
| Testing | `vitest`, `@testing-library/react` | `^2.1.2`, `^16.0.1` | Pengujian unit & integrasi komponen |

### Backend & Infrastruktur
- **Firebase Authentication**: Identitas pengguna mobile dan staf CMS.
- **Cloud Firestore**: Database utama dengan keamanan deklaratif (`firestore.rules` dan `firestore.indexes.json`).
- **Firebase Hosting**: Halaman statis publik (`public/index.html`, `public/privacy.html`, `public/delete-account.html`).
- **Supabase Storage**: Bucket privat `food-history-images` untuk foto makanan dan foto profil.
- **Supabase Edge Functions (Deno/TypeScript)**: `user-account-service`, `cms-media-access`, dan `sync-cms-staff`.
- **Vercel**: Konfigurasi hosting & security headers untuk Web CMS (`web-cms/vercel.json`).

---

## Arsitektur Sistem

```mermaid
flowchart TB
    subgraph Mobile ["OopsieEats Mobile (frontend/)"]
        MApp["Clean Architecture\n(app, core, features, infrastructure, shared)"]
        MYolo["On-Device YOLO26n TFLite\n(best.tflite ~9.4 MB, Background Isolate)"]
        MCache["Offline Layer\n(flutter_secure_storage, seed_foods.json, Firestore Cache)"]
    end

    subgraph CMS ["OopsieEats Web CMS (web-cms/)"]
        CApp["React 18 + TypeScript + Vite\n(6 Lazy Modules + RBAC Guard)"]
    end

    subgraph Firebase ["Google Firebase"]
        FAuth["Firebase Authentication\n(Email/Password, Google OAuth)"]
        FStore["Cloud Firestore\n(4-Role RBAC Rules)"]
        FHost["Firebase Hosting\n(Privacy & Delete Account Pages)"]
    end

    subgraph Supabase ["Supabase Backend"]
        Edge["Edge Functions (Deno/TS)\nuser-account-service\ncms-media-access\nsync-cms-staff"]
        Bucket["Private Storage Bucket\n(food-history-images + Owner RLS)"]
    end

    MApp --> MYolo
    MApp --> MCache
    MApp --> FAuth
    MApp --> FStore
    MApp --> Edge

    CApp --> FAuth
    CApp --> FStore
    CApp --> Edge

    Edge --> FAuth
    Edge --> FStore
    Edge --> Bucket
```

---

## Struktur Proyek

```text
OopsieEats/
├── frontend/                     # Aplikasi mobile Flutter (package:oopsieeats)
│   ├── android/                  # Konfigurasi Android (compileSdk/targetSdk 36, minSdk 23)
│   ├── assets/
│   │   ├── data/seed_foods.json  # Katalog pangan lokal fallback
│   │   ├── images/               # Aset gambar yang dipakai aplikasi
│   │   ├── models/               # best.tflite (~9.4 MB) & classes.txt (29 kelas)
│   │   └── onboarding/           # Ilustrasi makanan & stiker onboarding
│   ├── lib/
│   │   ├── app/                  # DI container & router
│   │   ├── core/                 # Konfigurasi, error/result, logging, storage, utils, AI contracts
│   │   ├── features/             # account_deletion, articles, authentication, biodata,
│   │   │                         # dashboard, food_scanning, meal_history, nutrition,
│   │   │                         # onboarding, profile, settings, splash
│   │   ├── infrastructure/       # Adapter AI (YOLO), Firebase, local storage, Supabase
│   │   └── shared/               # Design system, komponen Neo-Brutalism, widget bersama
│   └── test/                     # 54 berkas pengujian unit & widget Flutter
├── web-cms/                      # Panel administrasi React + TypeScript + Vite
│   ├── src/
│   │   ├── __tests__/            # 13 berkas pengujian Vitest
│   │   ├── components/           # Shell layout, modal, editorial TipTap, komponen UI
│   │   ├── context/              # AuthContext & state modul CMS
│   │   ├── core/                 # Firebase, Supabase, RBAC, security, env guard, validasi
│   │   ├── pages/                # Login, Dashboard, Users, Foods, Content, Media, StaffAccess
│   │   ├── services/             # Repository integrasi Firestore & Edge Functions
│   │   ├── styles/               # Tema CSS Neo-CMS
│   │   ├── types/                # Definisi tipe model, editorial, dan RBAC
│   │   └── utils/                # Codec editorial & formatter sitasi
│   ├── .env.example              # Template variabel environment client-safe Web CMS
│   └── vercel.json               # Konfigurasi deploy Vercel & security headers (CSP/HSTS)
├── supabase/
│   ├── functions/
│   │   ├── _shared/              # Verifikasi Firebase JWT & utilitas keamanan bersama
│   │   ├── cms-media-access/     # Akses media & batch signed URL khusus staf CMS
│   │   ├── sync-cms-staff/       # Sinkronisasi data staf CMS
│   │   └── user-account-service/ # Upload/sign/delete foto & penghapusan akun mandiri
│   └── migrations/
│       ├── 20261212000000_restrict_profile_photo_anon_rls.sql
│       └── 20261219000000_enforce_food_history_images_owner_rls.sql
├── public/                       # Aset web statis Firebase Hosting
│   ├── index.html
│   ├── privacy.html
│   └── delete-account.html
├── scripts/                      # Skrip verifikasi keamanan, lokal stack, & rilis
│   ├── local-supabase/           # setup.sh & teardown.sh untuk stack Supabase lokal
│   ├── migrations/               # SQL migrasi/prasyarat RLS & delegasi foto profil staf
│   ├── supabase_storage_rls.sql
│   ├── supabase_rls_test_cases.mjs
│   ├── test_firestore_rules_emulator.mjs
│   ├── verify_supabase_rls_local.mjs
│   ├── verify_supabase_rls_staging.mjs
│   ├── verify_webcms_deploy_config_local.mjs
│   └── validate_release.sh       # Skrip validasi rilis Android
├── firebase.json                 # Konfigurasi Auth, Firestore, Hosting, & Emulators
├── firestore.rules               # Aturan keamanan Firestore (RBAC 4-role)
├── firestore.indexes.json        # Indeks komposit Cloud Firestore
├── .env.example                  # Template konfigurasi --dart-define Flutter
└── README.md
```

---

## Persyaratan (Requirements)

- **Flutter SDK**: `>= 3.24.0` (Dart SDK `^3.13.4`)
- **Java Development Kit (JDK)**: OpenJDK 17 (`JavaVersion.VERSION_17`)
- **Android SDK**: `compileSdk = 36`, `targetSdk = 36`, `minSdk = 23`
- **Node.js & npm**: Node.js `>= 18` untuk Web CMS dan skrip pengujian keamanan
- **Firebase CLI**: Untuk deployment rules/hosting dan menjalankan emulators
- **Supabase CLI** *(opsional)*: Untuk pengembangan stack lokal, deployment Edge Functions, dan penerapan migrations

---

## Instalasi

```bash
git clone https://github.com/ahmadbadawiTzy/OopsieEats.git
cd OopsieEats

# Dependensi Flutter Mobile
cd frontend && flutter pub get

# Dependensi Web CMS
cd ../web-cms && npm ci
```

---

## Setup Pengembangan (Development Setup)

### 1. Aplikasi Mobile (Flutter)
```bash
cd frontend
flutter run \
  --dart-define=SUPABASE_URL=https://<your-project-ref>.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=<your-supabase-publishable-key>
```

### 2. Web CMS (React + Vite)
```bash
cd web-cms
cp .env.example .env.local
# Isi nilai Firebase/Supabase sesuai lingkungan development atau staging
npm run dev
```

### 3. Firebase Emulators (Opsional)
Konfigurasi port emulator pada `firebase.json`: Auth `9099`, Firestore `8080`, UI `4000`.
```bash
firebase emulators:start
```

### 4. Local Supabase Stack (Opsional)
```bash
./scripts/local-supabase/setup.sh
# Setelah selesai:
./scripts/local-supabase/teardown.sh
```

---

## Konfigurasi Environment

### Mobile (`frontend/`)
1. Pastikan `frontend/android/app/google-services.json` dan `frontend/lib/firebase_options.dart` sesuai proyek Firebase target.
2. Variabel Supabase dikonfigurasi melalui `--dart-define` (lihat template [`.env.example`](.env.example)):
   - `SUPABASE_URL`: URL proyek Supabase *(default kosong; aplikasi tetap berjalan offline tanpa upload cloud)*.
   - `SUPABASE_ANON_KEY`: *Publishable/anon key* Supabase.
   - `SUPABASE_BUCKET`: Nama bucket privat *(default: `food-history-images`)*.
   - `SUPABASE_PROFILE_BUCKET`: Nama bucket foto profil *(default mengikuti `SUPABASE_BUCKET`)*.
   - `SUPABASE_FIREBASE_TPA_ENABLED`: Flag boolean *(default: `false`)* untuk mengaktifkan injeksi JWT Firebase Third-Party Auth saat proyek Supabase sudah mengaktifkannya.

### Web CMS (`web-cms/`)
Salin [`web-cms/.env.example`](web-cms/.env.example) ke `web-cms/.env.local`. Semua variabel `VITE_*` ikut ter-bundle ke browser sehingga **hanya boleh berisi konfigurasi publik/client-safe**:
- `VITE_APP_ENV`: `development` | `staging` | `preview` | `production` (wajib eksplisit untuk production build).
- `VITE_ALLOW_PRODUCTION_BACKEND`: Default `false` sebagai *fail-closed guard* agar environment non-production tidak mengakses backend produksi tanpa sengaja.
- `VITE_CMS_USE_FIREBASE`: `true` untuk mode live Firebase Auth & Firestore (wajib pada production build).
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`.
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- Opsional (direkomendasikan sebelum enforcement produksi): `VITE_FIREBASE_APP_CHECK_PROVIDER` dan `VITE_FIREBASE_APP_CHECK_SITE_KEY`.

---

## Setup Supabase

Supabase digunakan secara khusus untuk penyimpanan citra privat (`food-history-images`) dan operasi backend terverifikasi melalui Edge Functions:

- **Kebijakan Upload & Media (`SupabaseConfig`)**:
  - Ukuran unggahan maksimal: `5 MB`.
  - Dimensi preprocessing maksimal: `1024 px` dengan kompresi JPEG kualitas `80`.
  - TTL default *signed URL* aplikasi mobile: `1 jam`.
- **Edge Functions (`supabase/functions/`)**:
  - `user-account-service`: Mengelola aksi pengguna terautentikasi seperti `upload-food-image`, `sign-food-image`, `delete-food-image`, foto profil, dan penghapusan akun mandiri.
  - `cms-media-access`: Menyediakan akses media dan pembuatan *signed URL* (tunggal maupun batch `sign-media-batch`) khusus staf CMS.
  - `sync-cms-staff`: Sinkronisasi data staf CMS dengan backend.
  - `_shared/firebaseAuth.ts` & `_shared/securityCore.ts`: Memverifikasi JWT Firebase serta memeriksa status aktif akun di Firestore secara *fail-closed*.

> [!IMPORTANT]  
> `SUPABASE_SERVICE_ROLE_KEY` dan `FIREBASE_WEB_API_KEY` **wajib** disimpan hanya sebagai **Supabase Edge Function Secrets**, tidak pernah ditaruh di kode klien Flutter maupun Web CMS.

---

## Database Migrations

File migrasi resmi berada di `supabase/migrations/`:

1. `20261212000000_restrict_profile_photo_anon_rls.sql`  
   Membatasi policy anonim pada bucket `food-history-images` agar folder `profile/` tidak dapat diakses tanpa autentikasi melalui Edge Function.
2. `20261219000000_enforce_food_history_images_owner_rls.sql`  
   Menghapus policy terbuka lama `TO public` dan menerapkan 4 policy kepemilikan (`SELECT`, `INSERT`, `UPDATE` dengan `USING` + `WITH CHECK`, dan `DELETE`) yang mewajibkan `public.oopsieeats_is_mobile_owner(name)` serta regex path ketat `^[a-zA-Z0-9_-]+/[0-9]+/food_[0-9]+\.(jpg|jpeg|png|webp)$`.

Prasyarat dan skrip bantu RLS lainnya tersedia di `scripts/migrations/` dan `scripts/supabase_storage_rls.sql`.

> [!WARNING]  
> Pastikan Edge Function `user-account-service` terbaru (mendukung `upload-food-image`, `sign-food-image`, dan `delete-food-image`) telah di-deploy ke project Supabase target **sebelum** menerapkan `20261219000000_enforce_food_history_images_owner_rls.sql` ke database remote.

---

## AI Food Recognition

- **Model**: YOLO26n format TensorFlow Lite (`frontend/assets/models/best.tflite`, ukuran ~`9,4 MB`).
- **Kelas Deteksi**: **29 kelas makanan** yang didefinisikan pada `frontend/assets/models/classes.txt` (antara lain `Nasi Goreng`, `Nasi Putih`, `Ayam Goreng`, `Bakso`, `Mie Goreng`, `Rendang Sapi`, `Sate`, `Pempek`, `Capcay`, `Tahu Goreng`, `Tempe Goreng`, `Telur Goreng`, `Telur Rebus`, buah-buahan, serta makanan umum lainnya).
- **Pipeline Inferensi (`frontend/lib/infrastructure/ai/yolo_detector_io.dart`)**:
  - Dieksekusi **100% on-device** menggunakan `tflite_flutter` pada *background isolate* sehingga foto pengguna tidak dikirim ke server inferensi eksternal.
  - Menggunakan `YoloLetterboxTransform` untuk mempertahankan rasio aspek gambar (menghindari distorsi pada foto portrait/landscape) sebelum dipetakan kembali ke koordinat asli.
  - File `.tflite` dikonfigurasi `noCompress("tflite")` pada `frontend/android/app/build.gradle.kts`.
- **Alur Human-in-the-Loop & Fallback**: Estimasi gramasi porsi tetap dikonfirmasi oleh pengguna. Untuk makanan di luar 29 kelas atau saat offline, tersedia pencarian katalog lokal dari `frontend/assets/data/seed_foods.json`.

---

## Web CMS

Aplikasi Web CMS (`web-cms/`) terpisah sepenuhnya dari aplikasi mobile agar kode administrasi tidak terdistribusi ke pengguna akhir:

- **Routing & Hak Akses (`web-cms/src/App.tsx`)**: Setiap modul dilindungi pemeriksaan izin RBAC (`dashboard:view`, `users:read`, `foods:read`, `articles:write_draft`, `media:upload`, `audit_logs:read`) dengan *lazy loading*.
- **Editorial Aman**: Konten artikel dibuat menggunakan TipTap dan disanitasi dengan DOMPurify sebelum dirender.
- **Deployment Vercel (`web-cms/vercel.json`)**: Build menggunakan `npm ci && npm run build` (output `dist/`) dilengkapi header keamanan produksi (`HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, dan `Content-Security-Policy` ketat).

---

## Pengujian (Testing)

### Flutter Mobile (54 berkas test)
```bash
cd frontend
flutter analyze
flutter test
```

### Web CMS (13 berkas test)
```bash
cd web-cms
npm test
```

### Skrip Verifikasi Keamanan & RLS
```bash
# Uji aturan keamanan Firestore di emulator
node scripts/test_firestore_rules_emulator.mjs

# Uji RLS Supabase lokal
node scripts/verify_supabase_rls_local.mjs

# Uji konfigurasi deploy Web CMS lokal
node scripts/verify_webcms_deploy_config_local.mjs
```

### Build & Validasi Rilis Android
Build rilis mewajibkan `frontend/android/key.properties` (*fail-fast*, tidak mengizinkan fallback ke debug key):
```bash
cd frontend
flutter build appbundle --release --obfuscate --split-debug-info=../symbols/android

# Validasi rilis dari root repositori
cd ..
./scripts/validate_release.sh
```

---

## Pertimbangan Keamanan (Security Considerations)

- **Firestore RBAC & Isolasi Data**: `firestore.rules` menerapkan kontrol akses berbasis peran (`super_admin`, `admin`, `content_editor`, `user`) dan membatasi data privat pengguna pada path milik masing-masing akun.
- **Verifikasi Fail-Closed di Edge Functions**: Setiap permintaan dilindungi verifikasi Firebase JWT dan pengecekan status akun Firestore secara *fail-closed* (gagal akses jika verifikasi status bermasalah atau akun tidak aktif).
- **RLS Storage Berbasis Kepemilikan**: Bucket `food-history-images` bersifat privat dengan kebijakan RLS ketat dan validasi pola path file di sisi database serta Edge Function.
- **Release Signing Ketat**: Konfigurasi Gradle release Android (`frontend/android/app/build.gradle.kts`) mengaktifkan minify/shrink resources dan hanya menerima signing config rilis resmi.
- **Web Security Headers**: Konfigurasi Vercel Web CMS menerapkan CSP, HSTS, anti-clickjacking (`X-Frame-Options: DENY`), dan pembatasan `Permissions-Policy`.
- **Zero Secrets di Repository**: File `.env`, `.env.*` (kecuali `.env.example`), keystore (`*.jks`, `*.keystore`, `*key.properties`), dan dump/snapshot lokal dikecualikan melalui `.gitignore`.

---

## Pengembang & Kontak

- **Pengembang**: Ahmad Badawi
- **Peran**: Software Developer & Architect of OopsieEats
- **Profil**: [GitHub](https://github.com/ahmadbadawiTzy) · [LinkedIn](https://www.linkedin.com/in/ahmad-badawi-b87274410) · [Instagram](https://instagram.com/1hmdbdw_)
- **Email**: `ahmadbadawi.biu.si@gmail.com`
