'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  computeMigratedFields,
  isLegacyProfileComplete,
  parseArgs,
  buildPlan,
  buildRestorePlan,
  assertPromotionResolved,
  maskEmail,
  normalizeOfflineInput,
  processOffline,
  validateSnapshot,
  sha256,
  writeSnapshotVerified,
} = require('./migrate_rbac_roles_and_status');

test('parseArgs defaults to dry-run and parses flags safely', () => {
  const def = parseArgs([]);
  assert.equal(def.mode, 'dry-run');
  assert.equal(def.projectId, 'nutriview-943cd');

  const apply = parseArgs(['--apply', '--promote-super-admin=Boss@OopsieEats.com']);
  assert.equal(apply.mode, 'apply');
  assert.equal(apply.promoteSuperAdmin, 'boss@oopsieeats.com');

  const rb = parseArgs(['--rollback']);
  assert.equal(rb.mode, 'rollback');
});

test('isLegacyProfileComplete handles missing flag via profile map inspection', () => {
  assert.equal(isLegacyProfileComplete({ is_profile_complete: true }), true);
  assert.equal(isLegacyProfileComplete({ is_profile_complete: false }), false);
  assert.equal(isLegacyProfileComplete({}), false);
  assert.equal(
    isLegacyProfileComplete({
      profile: {
        sex: 'male',
        age: 22,
        height_cm: 170,
        weight_kg: 65,
        activity_level: 'moderate',
        goal: 'maintain_weight',
      },
    }),
    true
  );
});

test('computeMigratedFields maps legacy users, admins, unknown roles, and super_admin promotion safely', () => {
  // Unknown role falls back to 'user' without privilege escalation
  const unknownRole = computeMigratedFields({
    email: 'test@example.com',
    role: 'god_mode',
    is_active: true,
    is_profile_complete: false,
  });
  assert.deepEqual(unknownRole, {
    role: 'user',
    status: 'pending_profile',
    is_active: true,
    is_profile_complete: false,
  });

  // Legacy admin becomes active admin
  const legacyAdmin = computeMigratedFields({
    email: 'staff@oopsieeats.com',
    role: 'admin',
    is_active: true,
  });
  assert.deepEqual(legacyAdmin, {
    role: 'admin',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
  });

  // Deactivated account maps to suspended
  const suspended = computeMigratedFields({
    email: 'banned@example.com',
    role: 'user',
    is_active: false,
    is_profile_complete: true,
  });
  assert.deepEqual(suspended, {
    role: 'user',
    status: 'suspended',
    is_active: false,
    is_profile_complete: true,
  });

  // Explicit super_admin promotion
  const promoted = computeMigratedFields(
    {
      email: 'lead@oopsieeats.com',
      role: 'admin',
      is_active: true,
    },
    'lead@oopsieeats.com'
  );
  assert.equal(promoted.role, 'super_admin');
  assert.equal(promoted.status, 'active');
});

test('parseArgs parses offline input/out flags and default snapshot derivation', () => {
  const off = parseArgs(['--input=capture.json', '--out=report.json', '--allow-missing-promotion']);
  assert.equal(off.offline, true);
  assert.equal(off.mode, 'dry-run');
  assert.equal(off.inputPath, path.resolve(process.cwd(), 'capture.json'));
  assert.equal(off.outPath, path.resolve(process.cwd(), 'report.json'));
  assert.equal(off.snapshotPath, path.resolve(process.cwd(), 'report.snapshot.json'));
  assert.equal(off.allowMissingPromotion, true);

  // Offline without --out must not clobber the live rollback snapshot path.
  const offDefault = parseArgs(['--input=capture.json']);
  assert.equal(offDefault.snapshotPath, path.resolve(process.cwd(), 'scripts/.rbac_offline_snapshot.json'));

  const explicit = parseArgs(['--apply', '--allow-missing-promotion', '--snapshot=custom.json']);
  assert.equal(explicit.mode, 'apply');
  assert.equal(explicit.allowMissingPromotion, true);
  assert.equal(explicit.snapshotPath, path.resolve(process.cwd(), 'custom.json'));
});

test('maskEmail keeps the domain but hides the local part', () => {
  assert.equal(maskEmail('ahmad@gmail.com'), 'a***@gmail.com');
  assert.equal(maskEmail('budi@yahoo.co.id'), 'b***@yahoo.co.id');
  assert.equal(maskEmail('  Lead@OopsieEats.com '), 'L***@OopsieEats.com');
  assert.equal(maskEmail(''), '***');
  assert.equal(maskEmail(null), '***');
  assert.equal(maskEmail('not-an-email'), '***');
});

test('buildRestorePlan restores absent fields as deletions (exact rollback)', () => {
  // New-format snapshot: `absent` is authoritative, including updated_at/updated_by.
  const exact = buildRestorePlan({
    uid: 'u1',
    before: { role: 'user', is_active: true, updated_at: '2026-01-01T00:00:00.000Z' },
    absent: ['status', 'is_profile_complete', 'updated_by'],
  });
  assert.deepEqual(exact.set, {
    role: 'user',
    is_active: true,
    updated_at: '2026-01-01T00:00:00.000Z',
  });
  assert.deepEqual(exact.delete, ['status', 'is_profile_complete', 'updated_by']);

  // Legacy snapshot (no `absent`): only the four migration fields are tracked,
  // and missing ones are treated as originally absent.
  const legacy = buildRestorePlan({ uid: 'u2', before: { role: 'user', is_active: true } });
  assert.deepEqual(legacy.set, { role: 'user', is_active: true });
  assert.deepEqual(legacy.delete, ['status', 'is_profile_complete']);
});

test('buildPlan preserves explicit status/is_active exactly and records absence', () => {
  const unchanged = buildPlan([
    {
      uid: 'a',
      data: { email: 'a@x.com', role: 'user', status: 'active', is_active: true, is_profile_complete: false },
    },
    {
      uid: 'b',
      data: { email: 'b@x.com', role: 'user', status: 'suspended', is_active: false, is_profile_complete: true },
    },
  ]);
  assert.equal(unchanged.pending.length, 0, 'explicit status/is_active must not be rewritten');

  const missingStatus = buildPlan([
    { uid: 'c', data: { email: 'c@x.com', role: 'user', is_active: true, is_profile_complete: true } },
  ]);
  assert.equal(missingStatus.pending.length, 1);
  const entry = missingStatus.snapshot.documents[0];
  assert.equal(entry.before.status, undefined);
  assert.ok(entry.absent.includes('status'));
  assert.equal(entry.after.status, 'active');
  // Rolling this back must delete `status` rather than leave the new value behind.
  const restore = buildRestorePlan(entry);
  assert.ok(restore.delete.includes('status'));
  assert.equal(restore.set.status, undefined);
  assert.equal(restore.set.role, 'user');
});

test('snapshot validation, 0600 write, read-back verification and SHA-256 integrity', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rbac-snapshot-'));
  try {
    const snapshot = {
      createdAt: '2026-11-28T00:00:00.000Z',
      projectId: 'nutriview-943cd',
      documents: [
        {
          uid: 'u1',
          email: 'x@y.com',
          before: { role: 'user' },
          absent: ['status'],
          after: { role: 'user', status: 'active' },
        },
      ],
    };

    assert.equal(validateSnapshot(snapshot), snapshot);
    assert.throws(() => validateSnapshot({}), /documents array/);
    assert.throws(() => validateSnapshot({ documents: [{}] }), /uid/);
    assert.throws(() => validateSnapshot({ documents: [{ uid: 'a', before: null }] }), /before/);
    assert.throws(
      () => validateSnapshot({ documents: [{ uid: 'a', before: {}, absent: 'status' }] }),
      /absent/
    );

    const file = path.join(dir, 'snapshot.json');
    const info = writeSnapshotVerified(file, snapshot);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'snapshot must be mode 0600');
    assert.match(info.sha256, /^[a-f0-9]{64}$/);
    assert.equal(info.bytes, fs.statSync(file).size);

    const content = fs.readFileSync(file, 'utf8');
    assert.equal(sha256(content), info.sha256, 'printed digest must match file bytes');
    assert.deepEqual(JSON.parse(content), snapshot);

    // Digest is stable for identical content and changes when content changes.
    assert.equal(sha256(content), sha256(content));
    assert.notEqual(sha256(content), sha256(`${content} `));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('assertPromotionResolved aborts apply on missing target unless allowed', () => {
  assert.throws(
    () =>
      assertPromotionResolved({
        requested: 'boss@oopsieeats.com',
        matched: false,
        allowMissing: false,
        mode: 'apply',
      }),
    /b\*\*\*@oopsieeats\.com.*not found/
  );
  assert.doesNotThrow(() =>
    assertPromotionResolved({
      requested: 'boss@oopsieeats.com',
      matched: false,
      allowMissing: true,
      mode: 'apply',
    })
  );
  assert.doesNotThrow(() =>
    assertPromotionResolved({
      requested: 'boss@oopsieeats.com',
      matched: false,
      allowMissing: false,
      mode: 'dry-run',
    })
  );
  assert.doesNotThrow(() =>
    assertPromotionResolved({ requested: null, matched: false, mode: 'apply' })
  );
});

test('offline input parsing produces masked report and full-data snapshot', () => {
  const input = {
    projectId: 'nutriview-943cd',
    capturedAt: '2026-11-28T00:00:00.000Z',
    documents: [
      { uid: 'u1', data: { email: 'ahmad@gmail.com', role: 'admin', is_active: true } },
      {
        uid: 'u2',
        data: {
          email: 'budi@yahoo.com',
          role: 'user',
          status: 'active',
          is_active: true,
          is_profile_complete: true,
        },
      },
    ],
  };

  const result = processOffline(input);
  assert.equal(result.report.mode, 'offline-dry-run');
  assert.deepEqual(result.report.summary, { scanned: 2, changed: 1, unchanged: 1 });
  assert.equal(result.report.documents.length, 1);
  assert.equal(result.report.documents[0].uid, 'u1');
  assert.equal(result.report.documents[0].email, 'a***@gmail.com');
  assert.equal(result.report.documents[0].changes.status.after, 'active');
  assert.equal(result.report.documents[0].changes.status.beforeAbsent, true);
  assert.equal(result.report.documents[0].changes.role, undefined);

  // Snapshot keeps the full email and exact absence metadata for rollback.
  assert.equal(result.snapshot.documents[0].email, 'ahmad@gmail.com');
  assert.ok(result.snapshot.documents[0].absent.includes('status'));
  assert.equal(result.snapshot.documents[0].before.role, 'admin');
  assert.equal(result.snapshot.source, 'offline-input');
  assert.equal(result.snapshot.capturedAt, input.capturedAt);

  // Promotion matching works offline and is reported masked.
  const promoted = processOffline(input, { promoteSuperAdmin: 'budi@yahoo.com' });
  assert.equal(promoted.promoteMatched, true);
  assert.equal(promoted.report.promotion.requested, 'b***@yahoo.com');
  assert.equal(promoted.report.promotion.matched, true);
  assert.equal(promoted.report.summary.changed, 2);

  const missing = processOffline(input, { promoteSuperAdmin: 'nobody@yahoo.com' });
  assert.equal(missing.promoteMatched, false);
  assert.equal(missing.report.promotion.matched, false);
});

test('offline input validation rejects malformed captures', () => {
  assert.throws(() => normalizeOfflineInput(null), /JSON object/);
  assert.throws(() => normalizeOfflineInput({ documents: 'x' }), /documents array/);
  assert.throws(() => normalizeOfflineInput({ documents: [{ uid: '' }] }), /uid/);
  assert.throws(
    () => normalizeOfflineInput({ documents: [{ uid: 'a', data: {} }, { uid: 'a', data: {} }] }),
    /Duplicate uid/
  );
  assert.throws(() => normalizeOfflineInput({ documents: [{ uid: 'a', data: [] }] }), /data must be an object/);
});
