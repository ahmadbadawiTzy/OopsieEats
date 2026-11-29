# OopsieEats Web CMS

Portal administrasi operasional berbasis **React 18 + TypeScript + Vite** untuk staf OopsieEats (`super_admin`, `admin`, `content_editor`).

## Menjalankan Secara Lokal

```bash
cd web-cms
npm install
npm run dev
```

## Pengujian & Build

```bash
npm test       # Menjalankan Vitest + React Testing Library
npm run build  # Type-check TypeScript + Vite production build (dist/)
```

## Environment Variables (`VITE_*`)

Gunakan hanya variabel publik client-side (JANGAN pernah menaruh `service_role` key atau private key Firebase Admin di `web-cms/`):

- `VITE_CMS_USE_FIREBASE`: set `'true'` untuk mengaktifkan autentikasi Firebase live (default `false` memakai `InMemoryCmsDataService` untuk simulasi/testing).
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`
- `VITE_SUPABASE_URL`: URL proyek Supabase (`https://rnfvudxqcwcwilcyicow.supabase.co`)
- `VITE_SUPABASE_ANON_KEY`: Supabase publishable/anon key (`sb_publishable_...`)

## Status Implementasi

- Seluruh 6 modul (`Dashboard`, `User Management`, `Food Management`, `Content Management`, `Media Management`, `Staff & Access + Audit Log`) pada `FirebaseCmsDataService` telah terhubung ke Firestore SDK (`getDocs`/`setDoc`/`updateDoc`/`deleteDoc`) dan Supabase private bucket (`food-history-images`) menggunakan Signed URL (TTL 1 jam + refresh otomatis).
- `InMemoryCmsDataService` hanya dipakai untuk unit test lokal atau mode simulasi saat `VITE_CMS_USE_FIREBASE` belum diaktifkan.
- Verifikasi: `19/19` Vitest pass (termasuk integration test Firestore & Supabase) dan `tsc && vite build` 0 error.
