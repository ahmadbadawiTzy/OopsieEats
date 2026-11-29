# Panduan Deployment Web CMS ke Vercel (Staging/Preview & Production)

Status Vercel saat ini (`ahmadbadawibmazpro-2709`, Hobby Plan): Belum ada project OopsieEats Web CMS.

> **Status verifikasi:** Dokumen ini hanya panduan konfigurasi. **Tidak ada preview deployment yang dijalankan** sebagai bagian dari perubahan ini. Tidak ada deployment produksi, dan backend produksi tidak disentuh.

## 1. Konfigurasi Project Vercel
- **Framework Preset:** `Vite`
- **Root Directory:** `web-cms`
- **Install Command:** `npm install`
- **Build Command:** `npm run build` (`tsc && vite build`)
- **Output Directory:** `dist`
- **SPA Fallback & Security Headers:** Sudah dikonfigurasi di `web-cms/vercel.json`:
  - `rewrites: /(.*) -> /index.html`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
  - `Content-Security-Policy` (allowlist: self, Google APIs/Firebase, Supabase REST + Realtime WS, Google Accounts frame)
- **Code Splitting:** `web-cms/vite.config.ts` memecah vendor chunks (`vendor-firebase`, `vendor-supabase`, `vendor-react`, `vendor-icons`).

## 2. Perilaku Fail-Closed (PENTING)

Sejak perubahan ini, aplikasi **tidak lagi memiliki fallback hardcoded** ke project produksi:

- `web-cms/src/core/firebase.ts` — config hanya dari `VITE_FIREBASE_*`; kosong = kosong. `getFirebaseApp()` melempar error jika `apiKey`/`projectId` kosong.
- `web-cms/src/core/supabase.ts` — URL/anon key hanya dari `VITE_SUPABASE_*`; `getSupabaseClient()` melempar error bila belum dikonfigurasi.
- `web-cms/src/main.tsx` — memanggil `validateRuntimeConfig()` sebelum membuat service. Jika tidak valid, yang dirender adalah **layar error konfigurasi** dan **tidak ada panggilan backend sama sekali**.

Artinya: Vercel Preview tanpa environment variables **tidak akan** diam-diam terhubung ke produksi. Ia akan berhenti dengan layar error yang menyebutkan variabel yang kurang (nama variabel saja — nilai/secret tidak pernah ditampilkan).

### Aturan validasi (`web-cms/src/core/env.ts`)
1. Live Firebase (flag `VITE_CMS_USE_FIREBASE=true`) **atau** production build mewajibkan `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.
2. `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` harus diisi keduanya atau kosong keduanya.
3. Jika `VITE_APP_ENV !== production`, project Firebase produksi (`nutriview-943cd`) atau Supabase produksi (`rnfvudxqcwcwilcyicow`) **ditolak**, kecuali `VITE_ALLOW_PRODUCTION_BACKEND=true`.
4. Production build dengan `VITE_CMS_USE_FIREBASE=false` **ditolak**, kecuali `VITE_ALLOW_DEMO_MODE=true` (mencegah CMS mock ter-ship ke produksi).
5. Production build tanpa live Firebase tetap mewajibkan `VITE_APP_ENV` eksplisit (`production|preview|staging`) — tidak ada default diam-diam.

## 3. Matriks Environment Variables (Preview vs Production)

Gunakan referensi `web-cms/.env.example`. Di Vercel Project Settings → Environment Variables, **pisahkan scope Preview dan Production**. Jangan pernah menyalin nilai produksi ke scope Preview.

| Variable | Preview (staging backend) | Production | Catatan |
| --- | --- | --- | --- |
| `VITE_APP_ENV` | `preview` | `production` | Wajib eksplisit. |
| `VITE_ALLOW_PRODUCTION_BACKEND` | `false` | `false` (atau tidak di-set) | `true` hanya untuk uji sadar & sementara. |
| `VITE_ALLOW_DEMO_MODE` | `false` | `false` | `true` hanya bila production memang demo. |
| `VITE_CMS_USE_FIREBASE` | `true` (atau `false` untuk preview tanpa backend) | `true` | Production wajib `true`. |
| `VITE_FIREBASE_PROJECT_ID` | **project staging** (bukan `nutriview-943cd`) | project produksi | Wajib beda project. |
| `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_APP_ID` | nilai project staging | nilai project produksi | Wajib lengkap. |
| `VITE_FIREBASE_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_MEASUREMENT_ID` | nilai project staging | nilai project produksi | Opsional untuk guard, wajib untuk fitur penuh. |
| `VITE_SUPABASE_URL` | URL project Supabase staging | URL project Supabase produksi | Dilarang menaruh ref produksi di Preview. |
| `VITE_SUPABASE_ANON_KEY` | publishable/anon key staging | publishable/anon key produksi | **Jangan pernah** `service_role` key. |

**Aturan tegas:** Preview/staging **tidak boleh** memakai backend produksi. Satu-satunya pengecualian adalah opt-in eksplisit `VITE_ALLOW_PRODUCTION_BACKEND=true`, dan itu harus dianggap sebagai tindakan sementara yang memerlukan review.

## 4. Firebase Authorized Domains
Setelah Preview Deployment dibuat, tambahkan domain preview (`*.vercel.app` atau URL preview spesifik) di **Firebase Console → Authentication → Settings → Authorized domains** pada **project staging** (APPROVAL REQUIRED jika menyentuh project produksi).

## 5. Checklist Sebelum Deploy
- [ ] Environment variables Preview diisi dengan project staging, bukan produksi.
- [ ] `VITE_APP_ENV` di-set eksplisit untuk setiap scope.
- [ ] `VITE_ALLOW_PRODUCTION_BACKEND` dan `VITE_ALLOW_DEMO_MODE` bernilai `false` (kecuali ada alasan tertulis).
- [ ] `npm test` lulus (termasuk `env_guard.test.ts`).
- [ ] `npx tsc --noEmit` bersih dan `npm run build` sukses.
- [ ] Verifikasi manual: preview tanpa env menampilkan layar error konfigurasi (bukan data produksi).
