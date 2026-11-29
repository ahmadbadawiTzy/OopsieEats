# Panduan Deployment Firebase (Firestore Rules & Emulator Verification)

Target Project: `nutriview-943cd` | File Rules: `firestore.rules`

## 1. Pre-Deployment Verification (Lokal — PASS 17/17)
Uji `firestore.rules` di Firestore Emulator dengan JDK >= 21 terisolasi (tanpa mengubah JDK sistem):
```bash
JAVA_HOME=/home/ahmadbadawi/Android/jbr PATH="/home/ahmadbadawi/Android/jbr/bin:$PATH" \
  firebase emulators:exec --only firestore --project nutriview-943cd \
  "node scripts/test_firestore_rules_emulator.mjs"
```

## 2. Pre-Deployment Checklist
- [ ] Backup rules produksi aktif saat ini (tersimpan di hasil audit MCP).
- [ ] Migrasi RBAC (`docs/DATABASE_MIGRATION.md`) sudah dijalankan sehingga `super_admin` pertama aktif.
- [ ] Aplikasi Mobile terbaru sudah memakai query `foods.where('is_active', isEqualTo: true)`.

## 3. Deploy Rules (APPROVAL REQUIRED)
```bash
firebase use nutriview-943cd
firebase deploy --only firestore:rules
```

## 4. Post-Deployment Verification
- Uji login user biasa di Mobile: baca `foods` aktif berhasil, baca `cms_articles` draft ditolak (403).
- Uji login `super_admin` di Web CMS: baca `users`, `foods`, `cms_articles`, `cms_config/global`, dan `cms_audit_logs` berhasil.

## 5. Rollback Procedure
Kembalikan `firestore.rules` ke versi commit sebelumnya lalu jalankan `firebase deploy --only firestore:rules`.
