# Release Checklist — OopsieEats `1.0.1+2003`

## Artefak Build Lokal (Terverifikasi)
- **Application ID:** `com.oopsieeats.app`
- **Version:** `1.0.1+2003`
- **AAB:** `frontend/build/app/outputs/bundle/release/app-release.aab`
- **AAB SHA-256:** `208579a5902a6a072f29857971d0e8a2ce1fd28614c8ee0267d3b1df10884cc7`
- **Upload Key SHA-1:** `7F:2A:D7:60:53:9A:BE:8D:4C:CE:C0:EA:32:66:BD:DE:A8:A5:7A:D8`
- **Mapping & Symbols:** `frontend/build/app/outputs/mapping/release/mapping.txt` & `symbols/android/`

## Checklist Pra-Upload Closed Testing
- [x] Mobile 100% consumer-only (`features/admin` dihapus, `flutter test` 318/318, `flutter analyze` 0 issue).
- [x] `USE_BIOMETRIC` & `USE_FINGERPRINT` dihapus via `tools:node="remove"`.
- [x] `scripts/validate_release.sh` lulus 24/24.
- [x] Firestore Security Rules teruji lokal di Emulator (26/26 PASS, JDK 25 terisolasi).
- [x] Supabase Storage RLS teruji lokal di Docker stack (32/32 PASS — synthetic HS256 JWT).
- [x] Web CMS terhubung penuh ke `FirebaseCmsDataService` + fail-closed env guard (`npm test` 54/54, `tsc` 0 error, `vite build` 0 warning, deploy config ALL PASS).
- [x] Skrip migrasi RBAC teruji (`11/11 PASS`, mendukung `.sha256` sidecar & exact rollback).
- [ ] Aktifkan Supabase Third-Party Auth (Firebase `nutriview-943cd`) & verifikasi real Firebase JWT.
- [ ] Jalankan migrasi RBAC pada produksi (`--dry-run` -> `--apply --promote-super-admin`).
- [ ] Terapkan `scripts/supabase_storage_rls.sql` ke Supabase live & seed tabel `public.cms_staff`.
- [ ] Deploy `firestore.rules` ke Firebase live (`nutriview-943cd`).
- [ ] Deploy Web CMS ke Vercel dengan environment variables produksi + daftarkan domain di Firebase Authorized Domains.
- [ ] Verifikasi Play Console (`versionCode` > 2002, kecocokan Upload Key & SHA-1 Play App Signing di Firebase).
- [ ] Tes end-to-end di perangkat Android fisik (upgrade 2002 -> 2003, Google Sign-In, Scanner, Upload Storage).
