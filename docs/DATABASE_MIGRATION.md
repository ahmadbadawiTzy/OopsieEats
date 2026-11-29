# Panduan Migrasi Database RBAC & Account Status

Skrip: `scripts/migrate_rbac_roles_and_status.js` — unit test: `scripts/migrate_rbac_roles_and_status.test.js` (**11/11 PASS**).

## 0. Status (2026-11-28)

| Langkah | Status | Bukti |
|---|---|---|
| Snapshot live read-only (28 user) | **SELESAI** | `/tmp/opencode/oopsieeats/rbac_live_snapshot.json` (mode 0600, SHA-256 `4095cbb4…e146`), diambil via Firebase MCP read-only |
| Offline dry-run (`--input` / `--out`) | **SELESAI — 28/28 dokumen terdiff, 0 tulisan Firestore** | laporan `/tmp/opencode/oopsieeats/rbac_dry_run_report.json` (+ `.snapshot.json`, 0600) |
| Unit test | **PASS 11/11** | `node scripts/migrate_rbac_roles_and_status.test.js` |
| `--apply` / `--promote-super-admin` / `--rollback` | **BELUM DIJALANKAN — butuh approval eksplisit** | — |

## 1. Kondisi Firestore Live Saat Ini (`nutriview-943cd`)
- Total dokumen `users`: **28 dokumen** (`role: user` = 26, `role: admin` = 2, `super_admin` = 0, `content_editor` = 0).
- Seluruh 28 dokumen **belum memiliki field `status`**; 5 dokumen belum memiliki `is_profile_complete`.
- Snapshot live juga mencatat: 28 tanpa `status`, 5 tanpa `is_profile_complete`, 5 tanpa `profile` (audit, bukan bagian migrasi).

## 2. Mode Operasi Skrip

| Mode | Perintah | Menyentuh Firestore? | Butuh `firebase-admin`? |
|---|---|---|---|
| Offline dry-run | `--input=<capture.json> --out=<report.json>` | **Tidak (0 tulisan)** | Tidak |
| Online dry-run | `--dry-run` | Read-only | Ya |
| Apply | `--apply [--promote-super-admin=<email>]` | **Ya — butuh approval** | Ya |
| Rollback | `--rollback --snapshot=<path>` | **Ya — butuh approval** | Ya |

### Mode offline (`--input`) — sudah dijalankan pada snapshot live
```bash
node scripts/migrate_rbac_roles_and_status.js \
  --dry-run --input=/tmp/opencode/oopsieeats/rbac_live_snapshot.json \
  --out=/tmp/opencode/oopsieeats/rbac_dry_run_report.json
```
Hasil aktual: `Mode: OFFLINE-DRY-RUN`, **28 dokumen** didiff (`status=<absent>->"active"` /
`"pending_profile"` sesuai legacy `is_active`/`is_profile_complete`), **email dimasking**
(`f***@gmail.com` — laporan tidak berisi alamat email utuh), snapshot rollback offline
ditulis terpisah (`<out>.snapshot.json`, mode **0600**) sehingga **tidak pernah menimpa**
snapshot rollback live (`scripts/.rbac_migration_snapshot.json`).

### Pemetaan status (deterministik, tanpa perubahan makna legacy)
| Kondisi legacy | `status` hasil migrasi |
|---|---|
| `is_active: false` | `suspended` (atau `deleted` bila sudah ditandai) |
| `is_active: true`, `is_profile_complete: false` | `pending_profile` |
| `is_active: true`, `is_profile_complete: true` | `active` |

Field legacy `is_active`/`is_profile_complete` **tetap ikut ditulis (dual-write)** — kompatibilitas
mundur terjaga, validasi tidak dilemahkan.

## 3. Jaminan Integritas Snapshot & Rollback

1. **Snapshot sebelum tulis pertama** — skrip menulis snapshot rollback *sebelum* batch Firestore apa pun.
2. **Mode 0600 + read-back + SHA-256** — file dibaca ulang, di-hash, dan digest-nya dicetak; kegagalan membaca/menulis snapshot menghentikan skrip.
3. **`absent` list eksplisit** — setiap dokumen mencatat field yang TIDAK ADA sebelum migrasi
   (`"absent": ["status","updated_at","updated_by"]`). Rollback memakai `FieldValue.delete()`
   untuk field tersebut → **mengembalikan keadaan persis seperti semula**, termasuk
   menghilangkan field yang sebelumnya tidak pernah ada (tidak meninggalkan sisa).
4. **Batching ≤ 500 dokumen** per batch Firestore.
5. **`assertPromotionResolved`** — `--apply` batal jika `--promote-super-admin` tidak cocok dengan
   user mana pun, kecuali `--allow-missing-promotion` dieksplisitkan (tidak pernah diam-diam mempromosikan).
6. **Audit trail** — perubahan `role` tercatat ke `cms_audit_logs` dengan `serverTimestamp`.

## 4. Prosedur Lengkap (Approval-Gated)

### Langkah A — Snapshot (SELESAI)
Snapshot live 28 dokumen tersimpan di `/tmp/opencode/oopsieeats/rbac_live_snapshot.json` (0600, di luar repo, tidak pernah di-commit).

### Langkah B — Dry-Run (SELESAI untuk offline; online opsional)
```bash
node scripts/migrate_rbac_roles_and_status.js --dry-run          # online, read-only
node scripts/migrate_rbac_roles_and_status.js --dry-run --input=<capture.json> --out=<report.json>   # offline
```
- Tinjau diff per dokumen; identifikasi 2 akun `admin` eksisting dan tentukan **1 email terverifikasi** sebagai calon `super_admin` pertama (jangan menebak/promosi otomatis).

### Langkah C — Apply + Promosi Super Admin (**APPROVAL REQUIRED — belum dijalankan**)
```bash
node scripts/migrate_rbac_roles_and_status.js --apply --promote-super-admin=<email-terverifikasi>
```

### Langkah D — Post-Deployment Verification
- ≥ 1 akun `role: 'super_admin'` & `status: 'active'`.
- Seluruh 28 dokumen memiliki `status` valid (`pending_profile` | `active` | `suspended` | `deleted`) dan konsisten dengan `is_active`.

### Langkah E — Rollback (**APPROVAL REQUIRED — belum dijalankan**)
```bash
node scripts/migrate_rbac_roles_and_status.js --rollback --snapshot=scripts/.rbac_migration_snapshot.json
```
Rollback mengembalikan `role`, `status`, `is_active`, `is_profile_complete`, `updated_at`,
`updated_by` milik dokumen dalam snapshot — dan **menghapus** (via `FieldValue.delete()`) field
yang dicatat `absent` — tanpa menghapus data yang dibuat setelah migrasi.
