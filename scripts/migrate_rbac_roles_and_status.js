#!/usr/bin/env node
/**
 * OopsieEats — Non-Destructive RBAC Role & Account Status Migration Utility
 *
 * Maps legacy `users/{uid}` documents (`is_active`, `is_profile_complete`, `role`)
 * to the decoupled 5-Role & 4-Account-Status schema while preserving full
 * backward compatibility (`is_active` and `is_profile_complete` dual-write).
 *
 * Canonical Roles (`role`):
 *   - 'user'           (OopsieEats Mobile consumer)
 *   - 'super_admin'    (OopsieEats Web CMS top-level administrator)
 *   - 'admin'          (OopsieEats Web CMS operational administrator)
 *   - 'content_editor' (OopsieEats Web CMS editorial staff)
 *
 *   - 'staff'          (read-only operational catalog)
 *
 * Canonical Account Statuses (`status`):
 *   - 'pending_profile' (is_active: true, is_profile_complete: false)
 *   - 'active'          (is_active: true, is_profile_complete: true)
 *   - 'suspended'       (is_active: false)
 *   - 'deleted'         (is_active: false)
 *
 * Usage:
 *   node scripts/migrate_rbac_roles_and_status.js --help
 *   node scripts/migrate_rbac_roles_and_status.js --dry-run
 *   node scripts/migrate_rbac_roles_and_status.js --apply [--promote-super-admin=<email>]
 *   node scripts/migrate_rbac_roles_and_status.js --rollback --snapshot=<path>
 *   node scripts/migrate_rbac_roles_and_status.js --input=<capture.json> --out=<report.json>
 *
 * Safety properties:
 *   - `--apply` aborts if `--promote-super-admin=<email>` does not match any user,
 *     unless `--allow-missing-promotion` is explicitly passed.
 *   - The rollback snapshot is written with mode 0600, read back, verified, and its
 *     SHA-256 digest is printed. It stores `updated_at`/`updated_by` and an explicit
 *     `absent` list so rollback restores missing fields as missing (not as leftovers).
 *   - User writes are committed in Firestore batches (<= 500 docs per batch).
 *   - `--input=<json>` is a fully offline dry-run mode: it never requires
 *     firebase-admin, never touches Firestore, and emits a JSON report via `--out`.
 */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const VALID_ROLES = new Set(['user', 'super_admin', 'admin', 'content_editor', 'staff']);
const VALID_STATUSES = new Set(['pending_profile', 'active', 'suspended', 'deleted']);

// Fields the migration itself may change (used for diff detection).
const MIGRATION_FIELDS = ['role', 'status', 'is_active', 'is_profile_complete'];
// Fields captured for an exact rollback (superset of MIGRATION_FIELDS).
const SNAPSHOT_FIELDS = [...MIGRATION_FIELDS, 'updated_at', 'updated_by'];
// Firestore hard limit is 500 writes per batch.
const BATCH_LIMIT = 500;

function parseArgs(argv) {
  const opts = {
    mode: 'dry-run',
    help: false,
    promoteSuperAdmin: null,
    allowMissingPromotion: false,
    inputPath: null,
    outPath: null,
    offline: false,
    snapshotExplicit: false,
    snapshotPath: null,
    projectId: process.env.FIREBASE_PROJECT_ID || 'nutriview-943cd',
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--dry-run') {
      opts.mode = 'dry-run';
    } else if (arg === '--apply') {
      opts.mode = 'apply';
    } else if (arg === '--rollback') {
      opts.mode = 'rollback';
    } else if (arg === '--allow-missing-promotion') {
      opts.allowMissingPromotion = true;
    } else if (arg.startsWith('--promote-super-admin=')) {
      opts.promoteSuperAdmin = arg.split('=').slice(1).join('=').trim().toLowerCase();
    } else if (arg.startsWith('--snapshot=')) {
      opts.snapshotPath = path.resolve(process.cwd(), arg.split('=').slice(1).join('=').trim());
      opts.snapshotExplicit = true;
    } else if (arg.startsWith('--input=')) {
      opts.inputPath = path.resolve(process.cwd(), arg.split('=').slice(1).join('=').trim());
      opts.offline = true;
    } else if (arg.startsWith('--out=')) {
      opts.outPath = path.resolve(process.cwd(), arg.split('=').slice(1).join('=').trim());
    } else if (arg.startsWith('--project=')) {
      opts.projectId = arg.split('=').slice(1).join('=').trim();
    }
  }

  if (!opts.snapshotPath) {
    if (opts.outPath) {
      opts.snapshotPath = path.resolve(`${opts.outPath.replace(/\.json$/i, '')}.snapshot.json`);
    } else if (opts.offline) {
      // Never clobber the live rollback snapshot during an offline dry-run.
      opts.snapshotPath = path.resolve(process.cwd(), 'scripts/.rbac_offline_snapshot.json');
    } else {
      opts.snapshotPath = path.resolve(process.cwd(), 'scripts/.rbac_migration_snapshot.json');
    }
  }

  return opts;
}

function printHelp() {
  console.log(`
OopsieEats RBAC Role & Account Status Migration Utility
=======================================================
Safely migrates Firestore users/{uid} documents to the 5-Role & 4-Account-Status
model without mutating or deleting legacy fields (is_active, is_profile_complete).

Options:
  --help, -h                        Show this help message and exit
  --dry-run                         Simulate migration without writing to Firestore (DEFAULT)
  --apply                           Write status/role updates and save a verified rollback snapshot
  --rollback                        Restore original fields from snapshot file (exact absence semantics)
  --promote-super-admin=<email>     Promote a specific verified staff email to 'super_admin'
  --allow-missing-promotion         Allow --apply when the promotion email matches no user (DEFAULT: abort)
  --snapshot=<path>                 Rollback snapshot JSON (default: scripts/.rbac_migration_snapshot.json)
  --input=<path>                    OFFLINE dry-run from a captured users JSON (no firebase-admin needed)
  --out=<path>                      Write the masked JSON diff report (offline mode)
  --project=<projectId>             Firebase project ID (default: nutriview-943cd)

Offline input schema:
  {
    "projectId": "nutriview-943cd",
    "capturedAt": "2026-11-28T00:00:00.000Z",
    "documents": [
      { "uid": "abc", "data": { "email": "...", "role": "...", "status": "...",
        "is_active": true, "is_profile_complete": true, "profile": { } } }
    ]
  }
`.trim());
}

/**
 * Checks whether a legacy user document has completed physical biodata.
 */
function isLegacyProfileComplete(data) {
  if (typeof data.is_profile_complete === 'boolean') {
    return data.is_profile_complete;
  }
  const p = data.profile;
  if (!p || typeof p !== 'object') {
    return false;
  }
  return (
    (p.sex === 'male' || p.sex === 'female') &&
    typeof p.age === 'number' && p.age >= 1 &&
    typeof p.height_cm === 'number' && p.height_cm >= 50 &&
    typeof p.weight_kg === 'number' && p.weight_kg >= 20 &&
    typeof p.activity_level === 'string' && p.activity_level.length > 0 &&
    typeof p.goal === 'string' && p.goal.length > 0
  );
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/**
 * Masks an email for console/report output while keeping the domain visible.
 * e.g. 'ahmad@gmail.com' -> 'a***@gmail.com'. Non-emails -> '***'.
 */
function maskEmail(email) {
  if (typeof email !== 'string') return '***';
  const trimmed = email.trim();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0 || at === trimmed.length - 1) return '***';
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  return `${local.slice(0, 1)}***@${domain}`;
}

/**
 * Deterministically resolves canonical role and account status from a user document.
 */
function computeMigratedFields(docData, promoteSuperAdminEmail = null) {
  const email = normalizeEmail(docData.email);
  let role = VALID_ROLES.has(docData.role) ? docData.role : 'user';

  if (promoteSuperAdminEmail && email === promoteSuperAdminEmail) {
    role = 'super_admin';
  }

  const isActiveBool = docData.is_active !== false;
  const profileComplete = isLegacyProfileComplete(docData);

  let status;
  if (docData.status === 'deleted') {
    status = 'deleted';
  } else if (docData.status === 'suspended' || !isActiveBool) {
    status = 'suspended';
  } else if (VALID_STATUSES.has(docData.status)) {
    status = docData.status;
  } else if (role === 'user' && !profileComplete) {
    status = 'pending_profile';
  } else {
    status = 'active';
  }

  const nextIsActive = status === 'active' || status === 'pending_profile';
  const nextIsProfileComplete = role !== 'user' ? true : profileComplete;

  return {
    role,
    status,
    is_active: nextIsActive,
    is_profile_complete: nextIsProfileComplete,
  };
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Builds a pure migration plan (no I/O, no firebase-admin).
 *
 * @param {Array<{uid: string, data: object, [key: string]: any}>} documents
 * @param {string|null} promoteSuperAdminEmail
 * @returns {{snapshot: object, pending: Array, promoteMatched: boolean}}
 */
function buildPlan(documents, promoteSuperAdminEmail = null) {
  const snapshot = { documents: [] };
  const pending = [];
  let promoteMatched = false;

  for (const doc of documents) {
    const data = doc.data || {};
    if (promoteSuperAdminEmail && normalizeEmail(data.email) === promoteSuperAdminEmail) {
      promoteMatched = true;
    }

    const next = computeMigratedFields(data, promoteSuperAdminEmail);
    const changes = {};
    for (const field of MIGRATION_FIELDS) {
      if (data[field] !== next[field]) {
        changes[field] = {
          before: hasOwn(data, field) ? data[field] : null,
          beforeAbsent: !hasOwn(data, field),
          after: next[field],
        };
      }
    }

    if (Object.keys(changes).length === 0) {
      continue;
    }

    // Capture exact pre-migration state for rollback. `absent` is authoritative:
    // fields listed there did not exist and MUST be deleted on rollback.
    const before = {};
    const absent = [];
    for (const field of SNAPSHOT_FIELDS) {
      if (hasOwn(data, field) && data[field] !== undefined) {
        before[field] = data[field];
      } else {
        absent.push(field);
      }
    }

    snapshot.documents.push({
      uid: doc.uid,
      email: hasOwn(data, 'email') ? data.email : null,
      before,
      absent,
      after: next,
    });

    pending.push({ ...doc, next, changes });
  }

  return { snapshot, pending, promoteMatched };
}

/**
 * Builds an exact rollback payload for one snapshot entry.
 *
 * Returns `{ set, delete }` instead of Firestore sentinels so it stays pure and
 * testable without firebase-admin. Legacy snapshots (no `absent` array) only ever
 * captured the four migration fields, so missing ones are treated as absent.
 */
function buildRestorePlan(entry) {
  const before = (entry && entry.before) || {};
  const absent = entry && Array.isArray(entry.absent) ? entry.absent : null;
  const tracked = absent ? SNAPSHOT_FIELDS : MIGRATION_FIELDS;
  const set = {};
  const remove = [];

  for (const field of tracked) {
    const isAbsent = absent ? absent.includes(field) : !hasOwn(before, field);
    if (isAbsent) {
      remove.push(field);
    } else if (hasOwn(before, field)) {
      set[field] = before[field];
    }
  }

  return { set, delete: remove };
}

function validateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('Snapshot must be a JSON object');
  }
  if (!Array.isArray(snapshot.documents)) {
    throw new Error('Snapshot is missing a documents array');
  }
  snapshot.documents.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`Snapshot documents[${index}] must be an object`);
    }
    if (typeof entry.uid !== 'string' || entry.uid.length === 0) {
      throw new Error(`Snapshot documents[${index}].uid must be a non-empty string`);
    }
    if (!entry.before || typeof entry.before !== 'object' || Array.isArray(entry.before)) {
      throw new Error(`Snapshot documents[${index}].before must be an object`);
    }
    if (entry.absent !== undefined && !Array.isArray(entry.absent)) {
      throw new Error(`Snapshot documents[${index}].absent must be an array when present`);
    }
  });
  return snapshot;
}

function serializeSnapshot(snapshot) {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function writeSnapshotVerified(filePath, snapshot) {
  const content = serializeSnapshot(snapshot);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, { encoding: 'utf8', mode: 0o600 });
  fs.chmodSync(filePath, 0o600);

  const readBack = fs.readFileSync(filePath, 'utf8');
  if (readBack !== content) {
    throw new Error(`Snapshot verification failed: read-back mismatch at ${filePath}`);
  }

  const digest = sha256(readBack);
  const checksumPath = `${filePath}.sha256`;
  fs.writeFileSync(checksumPath, `${digest}\n`, { encoding: 'utf8', mode: 0o600 });
  fs.chmodSync(checksumPath, 0o600);

  return {
    path: filePath,
    checksumPath,
    bytes: Buffer.byteLength(readBack, 'utf8'),
    sha256: digest,
  };
}

/**
 * Aborts an --apply run when a requested promotion matched nothing.
 * Dry-run and offline modes only warn (they never mutate anything).
 */
function assertPromotionResolved({ requested, matched, allowMissing = false, mode = 'dry-run' }) {
  if (!requested || matched || allowMissing || mode !== 'apply') {
    return;
  }
  throw new Error(
    `Promotion target ${maskEmail(requested)} was not found in the users collection. ` +
      'Aborting --apply. Pass --allow-missing-promotion only if this is intentional.'
  );
}

function normalizeOfflineInput(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Offline input must be a JSON object');
  }
  if (!Array.isArray(parsed.documents)) {
    throw new Error('Offline input requires a documents array');
  }

  const seen = new Set();
  const documents = parsed.documents.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`documents[${index}] must be an object`);
    }
    const uid = typeof entry.uid === 'string' ? entry.uid.trim() : '';
    if (!uid) {
      throw new Error(`documents[${index}].uid must be a non-empty string`);
    }
    if (seen.has(uid)) {
      throw new Error(`Duplicate uid in offline input: ${uid}`);
    }
    seen.add(uid);

    const data = entry.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`documents[${index}].data must be an object`);
    }
    return { uid, data };
  });

  return {
    projectId: typeof parsed.projectId === 'string' ? parsed.projectId : null,
    capturedAt: typeof parsed.capturedAt === 'string' ? parsed.capturedAt : null,
    documents,
  };
}

function loadOfflineInput(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    throw new Error(`Cannot read --input file ${filePath}: ${err.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in --input file ${filePath}: ${err.message}`);
  }
  return normalizeOfflineInput(parsed);
}

/**
 * Pure offline dry-run: produces the same per-document diff as live mode plus a
 * full rollback snapshot and a masked JSON report. No firebase-admin, no network.
 */
function processOffline(input, opts = {}) {
  const normalized = normalizeOfflineInput(input);
  const promoteSuperAdmin = opts.promoteSuperAdmin || null;
  const plan = buildPlan(normalized.documents, promoteSuperAdmin);
  const generatedAt = new Date().toISOString();

  const snapshot = {
    createdAt: generatedAt,
    projectId: normalized.projectId,
    source: 'offline-input',
    capturedAt: normalized.capturedAt,
    documents: plan.snapshot.documents,
  };

  const report = {
    mode: 'offline-dry-run',
    projectId: normalized.projectId,
    capturedAt: normalized.capturedAt,
    generatedAt,
    promotion: promoteSuperAdmin
      ? {
          requested: maskEmail(promoteSuperAdmin),
          matched: plan.promoteMatched,
          allowedMissing: Boolean(opts.allowMissingPromotion),
        }
      : null,
    summary: {
      scanned: normalized.documents.length,
      changed: plan.pending.length,
      unchanged: normalized.documents.length - plan.pending.length,
    },
    documents: plan.pending.map(({ uid, data, changes }) => ({
      uid,
      email: maskEmail(data.email),
      changes,
    })),
  };

  return { snapshot, report, pending: plan.pending, promoteMatched: plan.promoteMatched };
}

async function loadFirestore(projectId) {
  let admin;
  try {
    admin = require('firebase-admin');
  } catch (err) {
    throw new Error(
      'firebase-admin is required for live Firestore connection. ' +
        'Use --input=<json> for a fully offline dry-run, or install firebase-admin.'
    );
  }
  if (!admin.apps.length) {
    admin.initializeApp({ projectId });
  }
  return { admin, db: admin.firestore() };
}

function formatValue(change) {
  const before = change.beforeAbsent ? '<absent>' : JSON.stringify(change.before);
  return `${before}->${JSON.stringify(change.after)}`;
}

function describeChanges(changes) {
  return Object.entries(changes)
    .map(([field, change]) => `${field}=${formatValue(change)}`)
    .join(', ');
}

async function commitInBatches(db, admin, pending) {
  // Each document may require both an update and an immutable role-change log.
  const chunkSize = Math.floor(BATCH_LIMIT / 2);
  for (let i = 0; i < pending.length; i += chunkSize) {
    const batch = db.batch();
    for (const entry of pending.slice(i, i + chunkSize)) {
      batch.update(entry.ref, {
        ...entry.next,
        updated_at: new Date().toISOString(),
        updated_by: 'migration_script',
      }, { lastUpdateTime: entry.updateTime });
      if (entry.changes.role) {
        const ref = db.collection('cms_audit_logs').doc();
        batch.create(ref, {
          id: ref.id, user_id: entry.uid, entity_id: entry.uid,
          performed_by: 'migration_script', actor_role: 'system_migration',
          action: 'MIGRATE_ROLE', entity_type: 'user',
          new_role: entry.next.role,
          details: 'Migration from ' + (entry.data.role || 'unset'),
          created_at: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    }
    await batch.commit();
  }
  return pending.length;
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.offline && opts.mode !== 'dry-run') {
    throw new Error('--input offline mode is dry-run only. Do not pass --apply or --rollback.');
  }

  console.log(
    `[RBAC Migration] Mode: ${opts.offline ? 'OFFLINE-DRY-RUN' : opts.mode.toUpperCase()} | ` +
      `Project: ${opts.projectId}`
  );

  if (opts.offline) {
    const input = loadOfflineInput(opts.inputPath);
    const result = processOffline(input, opts);
    const snapshotInfo = writeSnapshotVerified(opts.snapshotPath, result.snapshot);

    for (const entry of result.pending) {
      console.log(`  - users/${entry.uid} (${maskEmail(entry.data.email)}): ${describeChanges(entry.changes)}`);
    }

    if (opts.promoteSuperAdmin && !result.promoteMatched) {
      console.warn(
        `[RBAC Migration] WARNING: promotion target ${maskEmail(opts.promoteSuperAdmin)} ` +
          'was not found in the offline input.'
      );
    }

    console.log(
      `[RBAC Migration] Offline dry-run complete. ${result.report.summary.changed} of ` +
        `${result.report.summary.scanned} documents would be updated.`
    );
    console.log(
      `[RBAC Migration] Rollback snapshot: ${snapshotInfo.path} ` +
        `(${snapshotInfo.bytes} bytes, mode 0600, sha256=${snapshotInfo.sha256})`
    );

    if (opts.outPath) {
      fs.mkdirSync(path.dirname(opts.outPath), { recursive: true });
      fs.writeFileSync(opts.outPath, `${JSON.stringify(result.report, null, 2)}\n`, 'utf8');
      console.log(`[RBAC Migration] Masked diff report written to ${opts.outPath}`);
    }
    return;
  }

  if (opts.mode === 'rollback') {
    if (!fs.existsSync(opts.snapshotPath)) {
      throw new Error(`Rollback snapshot not found at: ${opts.snapshotPath}`);
    }
    const raw = fs.readFileSync(opts.snapshotPath, 'utf8');
    const actualDigest = sha256(raw);
    const checksumPath = `${opts.snapshotPath}.sha256`;
    if (fs.existsSync(checksumPath)) {
      const expectedDigest = fs.readFileSync(checksumPath, 'utf8').trim();
      if (expectedDigest !== actualDigest) {
        throw new Error(`Snapshot checksum mismatch! expected=${expectedDigest} actual=${actualDigest}`);
      }
      console.log(`[RBAC Migration] Snapshot SHA-256 verified against ${checksumPath}: ${actualDigest}`);
    } else {
      console.log(`[RBAC Migration] Snapshot parsed (no .sha256 sidecar found). sha256=${actualDigest}`);
    }
    const snapshot = validateSnapshot(JSON.parse(raw));
    if (snapshot.source !== 'live-firestore' || snapshot.projectId !== opts.projectId) {
      throw new Error('Rollback requires a live snapshot from the same project.');
    }

    const { admin, db } = await loadFirestore(opts.projectId);
    const reviveValue = (val) => {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        const secs = typeof val._seconds === 'number' ? val._seconds : val.seconds;
        const nanos = typeof val._nanoseconds === 'number' ? val._nanoseconds : val.nanoseconds;
        if (typeof secs === 'number' && typeof nanos === 'number') {
          return new admin.firestore.Timestamp(secs, nanos);
        }
      }
      return val;
    };

    const entries = snapshot.documents || [];
    let restored = 0;

    for (let i = 0; i < entries.length; i += BATCH_LIMIT) {
      const chunk = entries.slice(i, i + BATCH_LIMIT);
      const batch = db.batch();
      for (const entry of chunk) {
        const plan = buildRestorePlan(entry);
        const payload = {};
        for (const [k, v] of Object.entries(plan.set)) {
          payload[k] = reviveValue(v);
        }
        for (const field of plan.delete) {
          payload[field] = admin.firestore.FieldValue.delete();
        }
        batch.update(db.collection('users').doc(entry.uid), payload);
      }
      await batch.commit();
      restored += chunk.length;
    }

    console.log(`[RBAC Migration] Rollback completed. Restored ${restored} user documents exactly.`);
    return;
  }

  const { admin, db } = await loadFirestore(opts.projectId);
  const snap = await db.collection('users').get();
  console.log(`[RBAC Migration] Scanned ${snap.size} user documents.`);

  const documents = snap.docs.map((docSnap) => ({
    uid: docSnap.id,
    data: docSnap.data(),
    ref: docSnap.ref,
    updateTime: docSnap.updateTime,
  }));
  if (opts.promoteSuperAdmin && opts.mode === 'apply') {
    const matches = documents.filter(doc => normalizeEmail(doc.data.email) === opts.promoteSuperAdmin);
    if (matches.length > 0) {
      const identity = await admin.auth().getUserByEmail(opts.promoteSuperAdmin);
      if (matches.length !== 1 || matches[0].uid !== identity.uid || !identity.emailVerified || identity.disabled) {
        throw new Error('Promotion requires one active, verified Firebase Auth identity matching the profile UID.');
      }
    }
  }
  const plan = buildPlan(documents, opts.promoteSuperAdmin);

  for (const entry of plan.pending) {
    console.log(`  - users/${entry.uid} (${maskEmail(entry.data.email)}): ${describeChanges(entry.changes)}`);
  }

  if (opts.promoteSuperAdmin && !plan.promoteMatched) {
    // Throws for --apply unless --allow-missing-promotion; warns for dry-run.
    assertPromotionResolved({
      requested: opts.promoteSuperAdmin,
      matched: false,
      allowMissing: opts.allowMissingPromotion,
      mode: opts.mode,
    });
    console.warn(
      `[RBAC Migration] WARNING: promotion target ${maskEmail(opts.promoteSuperAdmin)} ` +
        'was not found in users collection.'
    );
  }

  if (opts.mode !== 'apply') {
    console.log(
      `[RBAC Migration] Dry-run complete. ${plan.pending.length} documents would be updated. ` +
        'No writes performed.'
    );
    return;
  }

  // Rollback snapshot MUST exist and be verified before the first mutation.
  const snapshotRecord = {
    createdAt: new Date().toISOString(),
    projectId: opts.projectId,
    source: 'live-firestore',
    documents: plan.snapshot.documents,
  };
  const snapshotInfo = writeSnapshotVerified(opts.snapshotPath, snapshotRecord);
  console.log(
    `[RBAC Migration] Pre-migration snapshot saved to ${snapshotInfo.path} ` +
      `(${snapshotInfo.bytes} bytes, mode 0600, sha256=${snapshotInfo.sha256})`
  );

  const applied = await commitInBatches(db, admin, plan.pending);
  console.log(`[RBAC Migration] Applied updates to ${applied} documents with atomic role-change logs.`);
}

if (require.main === module) {
  run().catch((err) => {
    console.error(`[RBAC Migration] Error: ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  // Existing API (kept stable for backward-compatible tests/consumers)
  computeMigratedFields,
  isLegacyProfileComplete,
  parseArgs,
  // Pure helpers (unit-testable, no firebase-admin)
  buildPlan,
  buildRestorePlan,
  assertPromotionResolved,
  maskEmail,
  normalizeOfflineInput,
  processOffline,
  validateSnapshot,
  serializeSnapshot,
  sha256,
  // I/O helpers
  loadOfflineInput,
  writeSnapshotVerified,
  // Constants
  MIGRATION_FIELDS,
  SNAPSHOT_FIELDS,
  BATCH_LIMIT,
};
