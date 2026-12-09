/**
 * OopsieEats — Real Firestore Security Rules Authorization Test Suite (Firebase Emulator)
 *
 * Menjalankan pengujian positif & negatif langsung terhadap `firestore.rules`
 * di Firestore Emulator lokal (127.0.0.1:8080). Tidak menyentuh produksi.
 */

import assert from 'node:assert/strict';

const PROJECT_ID = 'demo-oopsieeats';
const BASE_URL = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

function makeEmulatorJwt(uid, email, claims = {}) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: `https://securetoken.google.com/${PROJECT_ID}`,
      aud: PROJECT_ID,
      sub: uid,
      user_id: uid,
      email, email_verified: true, auth_time: Math.floor(Date.now() / 1000),
      ...claims,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString('base64url');
  return `${header}.${payload}.`;
}

function toFsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFsValue) } };
  if (typeof v === 'object') {
    const fields = {};
    for (const [k, val] of Object.entries(v)) fields[k] = toFsValue(val);
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

function toFsDoc(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) fields[k] = toFsValue(v);
  return { fields };
}

async function fsReq(method, docPath, { token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}/${docPath}`, {
    method,
    headers,
    body: body ? JSON.stringify(toFsDoc(body)) : undefined,
  });
  const text = await res.text();
  return { status: res.status, text };
}

async function seed(docPath, data) {
  const res = await fsReq('PATCH', docPath, { token: 'owner', body: data });
  assert.equal(res.status, 200, `Seed failed for ${docPath}: ${res.text}`);
}

async function commitAccountChange(token, actor, target, patch, log) {
  const root = `projects/${PROJECT_ID}/databases/(default)/documents`;
  const id = `log-${Date.now()}-${crypto.randomUUID()}`;
  const data = { ...patch, updated_by: actor.uid, updated_at: now, last_admin_audit_id: id };
  const audit = {
    id, user_id: target, entity_id: target, entity_type: 'user',
    actor_role: actor.role, performed_by: actor.uid, ...log,
  };
  const writes = [
    { update: { name: `${root}/users/${target}`, ...toFsDoc(data) }, updateMask: { fieldPaths: Object.keys(data) } },
    { update: { name: `${root}/cms_audit_logs/${id}`, ...toFsDoc(audit) },
      updateTransforms: [{ fieldPath: 'created_at', setToServerValue: 'REQUEST_TIME' }] },
  ];
  const response = await fetch(`${BASE_URL}:commit`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes }),
  });
  return { status: response.status, text: await response.text() };
}

async function createAuditLog(token, id, audit) {
  const root = `projects/${PROJECT_ID}/databases/(default)/documents`;
  const writes = [
    {
      update: { name: `${root}/cms_audit_logs/${id}`, ...toFsDoc({ id, ...audit }) },
      updateTransforms: [{ fieldPath: 'created_at', setToServerValue: 'REQUEST_TIME' }],
    },
  ];
  const response = await fetch(`${BASE_URL}:commit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes }),
  });
  return { status: response.status, text: await response.text() };
}

const now = '2026-11-28T00:00:00.000Z';

async function runTests() {
  // 1. Seed fixture accounts & documents via emulator owner bypass
  await seed('users/super-1', {
    uid: 'super-1', email: 'super@oopsieeats.com', full_name: 'Super Admin',
    role: 'super_admin', status: 'active', is_active: true, created_at: now, updated_at: now,
  });
  await seed('users/admin-1', {
    uid: 'admin-1', email: 'admin@oopsieeats.com', full_name: 'Admin Ops',
    role: 'admin', status: 'active', is_active: true, created_at: now, updated_at: now,
  });
  await seed('users/editor-1', {
    uid: 'editor-1', email: 'editor@oopsieeats.com', full_name: 'Editor Biasa',
    role: 'content_editor', status: 'active', is_active: true, permissions: [], created_at: now, updated_at: now,
  });
  await seed('users/editor-pub', {
    uid: 'editor-pub', email: 'pub@oopsieeats.com', full_name: 'Senior Editor',
    role: 'content_editor', status: 'active', is_active: true, permissions: ['articles:publish'], created_at: now, updated_at: now,
  });
  await seed('users/user-1', {
    uid: 'user-1', email: 'u1@gmail.com', full_name: 'User Satu',
    role: 'user', status: 'active', is_active: true, created_at: now, updated_at: now,
  });
  await seed('users/user-2', {
    uid: 'user-2', email: 'u2@gmail.com', full_name: 'User Dua',
    role: 'user', status: 'active', is_active: true, created_at: now, updated_at: now,
  });
  await seed('users/user-pending', {
    uid: 'user-pending', email: 'pending@gmail.com', full_name: 'User Pending',
    role: 'user', status: 'pending_profile', is_active: true, is_profile_complete: false, created_at: now, updated_at: now,
  });
  await seed('users/user-no-uid', {
    email: 'nouid@gmail.com', full_name: 'Legacy No UID',
    role: 'user', status: 'active', is_active: true, created_at: now, updated_at: now,
  });
  await seed('users/user-susp', {
    uid: 'user-susp', email: 'susp@gmail.com', full_name: 'User Suspended',
    role: 'user', status: 'suspended', is_active: false, created_at: now, updated_at: now,
  });
  await seed('users/user-susp/meals/m1', {
    id: 1, meal_type: 'lunch', consumed_at: now, consumed_date: '2026-11-28',
    items: [{ name: 'Nasi' }], totals: { calories_kcal: 200, protein_g: 4, carbs_g: 44, fat_g: 0.4 }, created_at: now,
  });
  await seed('users/user-2/meals/m2', {
    id: 2, meal_type: 'dinner', consumed_at: now, consumed_date: '2026-11-28',
    items: [{ name: 'Ayam' }], totals: { calories_kcal: 300, protein_g: 30, carbs_g: 0, fat_g: 10 }, created_at: now,
  });
  await seed('foods/101', { name: 'Nasi Putih', is_active: true });
  await seed('foods/102', { name: 'Makanan Nonaktif', is_active: false });
  await seed('foods/legacy-1', {
    id: 9001, name: 'Tempe', name_en: 'Tempeh', serving_size_g: 100,
    deactivation_reason: 'legacy import', is_active: true,
  });
  await seed('cms_articles/art-pub', { title: 'Published', status: 'published', author_id: 'super-1', updated_at: now });
  await seed('cms_articles/art-draft', { title: 'Draft', status: 'draft', author_id: 'editor-1', updated_at: now });
  await seed('cms_articles/art-super-draft', { title: 'Super Draft', status: 'draft', author_id: 'super-1', updated_at: now });
  await seed('cms_articles/art-arch', { title: 'Archived', status: 'archived', author_id: 'super-1', updated_at: now });
  await seed('cms_articles/art-legacy', {
    title: 'Legacy Artikel', status: 'draft', reading_time_minutes: 5, updated_at: now,
  });
  await seed('cms_media/m-ed', {
    id: 'm-ed', file_name: 'foto.webp', storage_path: 'cms-media/editor-1/foto.webp',
    mime_type: 'image/webp', size_bytes: 1024, uploaded_by: 'editor-1', created_at: now,
  });
  await seed('cms_media/m-ed-2', {
    id: 'm-ed-2', file_name: 'moderasi.webp', storage_path: 'cms-media/editor-1/moderasi.webp',
    mime_type: 'image/webp', size_bytes: 1024, uploaded_by: 'editor-1', created_at: now,
  });
  await seed('cms_media/m-admin', {
    id: 'm-admin', file_name: 'ops.webp', storage_path: 'cms-media/admin-1/ops.webp',
    mime_type: 'image/webp', size_bytes: 2048, uploaded_by: 'admin-1', created_at: now,
  });
  await seed('cms_audit_logs/log-1', {
    id: 'log-1', action: 'INIT', entity_type: 'config', entity_id: 'global',
    performed_by: 'super-1', actor_role: 'super_admin', user_id: 'super-1', user_email: 'super@oopsieeats.com', details: 'Init', created_at: now,
  });

  const tSuper = makeEmulatorJwt('super-1', 'super@oopsieeats.com');
  const tAdmin = makeEmulatorJwt('admin-1', 'admin@oopsieeats.com');
  const tEditor = makeEmulatorJwt('editor-1', 'editor@oopsieeats.com');
  const tEditorPub = makeEmulatorJwt('editor-pub', 'pub@oopsieeats.com');
  const tUser1 = makeEmulatorJwt('user-1', 'u1@gmail.com');
  const tUserNoUid = makeEmulatorJwt('user-no-uid', 'nouid@gmail.com');
  const tSusp = makeEmulatorJwt('user-susp', 'susp@gmail.com');

  const mealItem = (id) => ({
    id, food_id: 101, food_name: 'Nasi Putih', portion_grams: 100,
    calories_kcal: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3, source: 'TKPI',
  });

  const cases = [
    ['Operational staff food create/update allowed, delete denied, strict status/revocation & self password audit', async () => {
      const token = makeEmulatorJwt('ops', 'ops@example.test');
      const doc = { role: 'staff', status: 'active', is_active: true };
      await seed('users/ops', doc);
      assert.equal((await fsReq('GET', 'foods/102', { token })).status, 200);
      for (const path of ['users/user-1', 'cms_media/m-admin', 'cms_articles/art-draft', 'cms_audit_logs/log-1']) {
        assert.equal((await fsReq('GET', path, { token })).status, 403, path);
      }
      // Staff boleh create/update food valid (untuk Food Staff workflow), tapi DILARANG delete food
      assert.equal((await fsReq('PATCH', 'foods/test-staff', { token, body: { name: 'Tahu Kukus', is_active: true, calories_kcal_per_100g: 76, protein_g_per_100g: 8, carbs_g_per_100g: 2, fat_g_per_100g: 4 } })).status, 200);
      assert.equal((await fsReq('DELETE', 'foods/test-staff', { token })).status, 403);
      // Staff boleh mencatat ACCOUNT_PASSWORD_CHANGE untuk diri sendiri & FOOD_UPSERT
      const pwdLog = await createAuditLog(token, `log-${Date.now()}-staffpwd1`, {
        action: 'ACCOUNT_PASSWORD_CHANGE', entity_type: 'user', entity_id: 'ops',
        performed_by: 'ops', actor_role: 'staff', user_id: 'ops', user_email: 'ops@example.test', details: 'Self password change',
      });
      assert.equal(pwdLog.status, 200, pwdLog.text);
      // Staff dilarang memalsukan log config
      const badLog = await createAuditLog(token, `log-${Date.now()}-staffbad1`, {
        action: 'SYSTEM_CONFIG_UPDATE', entity_type: 'config', entity_id: 'global',
        performed_by: 'ops', actor_role: 'staff', user_id: 'ops', details: 'Fake config',
      });
      assert.equal(badLog.status, 403, badLog.text);
      for (const invalid of [{ role: 'unknown' }, { status: 'pending_profile' }, { is_active: false }]) {
        await seed('users/ops', { ...doc, ...invalid });
        assert.equal((await fsReq('GET', 'foods/102', { token })).status, 403);
      }
      await seed('users/ops', doc);
      for (const claims of [{ email_verified: false }, { auth_time: 1 }]) {
        const denied = makeEmulatorJwt('ops', 'ops@example.test', claims);
        assert.equal((await fsReq('GET', 'foods/102', { token: denied })).status, 403);
      }
    }],
    ['1. Unauthenticated read foods ditolak (403)', async () => {
      assert.equal((await fsReq('GET', 'foods/101')).status, 403);
    }],
    ['2. Active user baca profil sendiri diizinkan (200)', async () => {
      assert.equal((await fsReq('GET', 'users/user-1', { token: tUser1 })).status, 200);
    }],
    ['3. Active user baca profil & meal user lain ditolak (403)', async () => {
      assert.equal((await fsReq('GET', 'users/user-2', { token: tUser1 })).status, 403);
      assert.equal((await fsReq('GET', 'users/user-2/meals/m2', { token: tUser1 })).status, 403);
    }],
    ['4. Active user ubah role sendiri ke super_admin ditolak (403)', async () => {
      const r = await fsReq('PATCH', 'users/user-1', {
        token: tUser1,
        body: { uid: 'user-1', email: 'u1@gmail.com', full_name: 'Hacker', role: 'super_admin', status: 'active', is_active: true, created_at: now, updated_at: now },
      });
      assert.equal(r.status, 403);
    }],
    ['5. Active user baca artikel draft ditolak (403), artikel published diizinkan (200)', async () => {
      assert.equal((await fsReq('GET', 'cms_articles/art-draft', { token: tUser1 })).status, 403);
      assert.equal((await fsReq('GET', 'cms_articles/art-pub', { token: tUser1 })).status, 200);
    }],
    ['6. Active user tulis cms_config / foods / cms_audit_logs ditolak (403)', async () => {
      assert.equal((await fsReq('PATCH', 'cms_config/global', { token: tUser1, body: { maintenance_mode: true, atwater_max_deviation_percent: 30 } })).status, 403);
      assert.equal((await fsReq('PATCH', 'foods/999', { token: tUser1, body: { name: 'Fake', is_active: true } })).status, 403);
      assert.equal((await fsReq('PATCH', 'cms_audit_logs/fake', { token: tUser1, body: { performed_by: 'user-1', actor_role: 'user', user_id: 'user-1', action: 'X', entity_type: 'user', created_at: now } })).status, 403);
    }],
    ['7. Suspended user update profil sendiri & delete meal sendiri ditolak (403)', async () => {
      const rUpd = await fsReq('PATCH', 'users/user-susp', {
        token: tSusp,
        body: { uid: 'user-susp', email: 'susp@gmail.com', full_name: 'Unban', role: 'user', status: 'active', is_active: true, created_at: now, updated_at: now },
      });
      assert.equal(rUpd.status, 403);
      assert.equal((await fsReq('DELETE', 'users/user-susp/meals/m1', { token: tSusp })).status, 403);
    }],
    ['8. Content Editor tanpa articles:publish dilarang publish atau unpublish artikel (403)', async () => {
      assert.equal((await fsReq('PATCH', 'cms_articles/art-draft', { token: tEditor, body: { title: 'Draft', status: 'published', updated_at: now } })).status, 403);
      assert.equal((await fsReq('PATCH', 'cms_articles/art-pub', { token: tEditor, body: { title: 'Pub', status: 'draft', updated_at: now } })).status, 403);
    }],
    ['9. Content Editor dengan articles:publish boleh publish draft (200), dilarang unarchive artikel archived (403)', async () => {
      assert.equal((await fsReq('PATCH', 'cms_articles/art-draft', { token: tEditorPub, body: { title: 'Draft->Pub', status: 'published', author_id: 'editor-1', updated_at: now } })).status, 200);
      assert.equal((await fsReq('PATCH', 'cms_articles/art-arch', { token: tEditorPub, body: { title: 'Arch->Pub', status: 'published', author_id: 'super-1', updated_at: now } })).status, 403);
    }],
    ['10. Admin dilarang mengubah atau menghapus Super Admin (403), tapi boleh suspend user biasa (200)', async () => {
      const rSuper = await fsReq('PATCH', 'users/super-1', {
        token: tAdmin,
        body: { uid: 'super-1', email: 'super@oopsieeats.com', full_name: 'Hacked', role: 'super_admin', status: 'suspended', is_active: false, created_at: now, updated_at: now },
      });
      assert.equal(rSuper.status, 403);
      assert.equal((await fsReq('DELETE', 'users/super-1', { token: tAdmin })).status, 403);

      const rUser = await fsReq('PATCH', 'users/user-2', {
        token: tAdmin,
        body: { uid: 'user-2', email: 'u2@gmail.com', full_name: 'User Dua', role: 'user', status: 'suspended', is_active: false, created_at: now, updated_at: now },
      });
      assert.equal(rUser.status, 403);
      const change = await commitAccountChange(tAdmin, { uid: 'admin-1', role: 'admin' }, 'user-2',
        { status: 'suspended', is_active: false }, { action: 'USER_SUSPEND' });
      assert.equal(change.status, 200, change.text);
    }],
    ['11. Admin dilarang mengubah permissions atau cms_config (403)', async () => {
      const rPerm = await fsReq('PATCH', 'users/editor-1', {
        token: tAdmin,
        body: { uid: 'editor-1', email: 'editor@oopsieeats.com', full_name: 'Editor Biasa', role: 'content_editor', status: 'active', is_active: true, permissions: ['articles:publish'], created_at: now, updated_at: now },
      });
      assert.equal(rPerm.status, 403);
      assert.equal((await fsReq('PATCH', 'cms_config/global', { token: tAdmin, body: { maintenance_mode: true, atwater_max_deviation_percent: 30 } })).status, 403);
    }],
    ['12. Super Admin boleh ubah cms_config valid & role staf (200), tapi schema pollution ditolak (403)', async () => {
      assert.equal((await fsReq('PATCH', 'cms_config/global', { token: tSuper, body: { maintenance_mode: false, atwater_max_deviation_percent: 25 } })).status, 200);
      assert.equal((await fsReq('PATCH', 'cms_config/global', { token: tSuper, body: { maintenance_mode: false, atwater_max_deviation_percent: 99, evil_field: 'x' } })).status, 403);
      const rRole = await fsReq('PATCH', 'users/editor-1', {
        token: tSuper,
        body: { uid: 'editor-1', email: 'editor@oopsieeats.com', full_name: 'Editor Biasa', role: 'content_editor', status: 'active', is_active: true, permissions: ['articles:publish'], created_at: now, updated_at: now },
      });
      assert.equal(rRole.status, 403);
      const patch = { role: 'content_editor', permissions: ['articles:publish'], is_profile_complete: true };
      const log = { action: 'STAFF_ROLE_UPDATE', new_role: patch.role, new_permissions: patch.permissions };
      const actor = { uid: 'super-1', role: 'super_admin' };
      const stale = makeEmulatorJwt(actor.uid, 'super@oopsieeats.com', { auth_time: Math.floor(Date.now()/1000) - 600 });
      assert.equal((await commitAccountChange(stale, actor, 'editor-1', patch, log)).status, 403);
      const change = await commitAccountChange(tSuper, actor, 'editor-1', patch, log);
      assert.equal(change.status, 200, change.text);
    }],
    ['13. Audit log immutable: Super Admin & Admin dilarang update atau delete cms_audit_logs (403)', async () => {
      assert.equal((await fsReq('PATCH', 'cms_audit_logs/log-1', { token: tSuper, body: { id: 'log-1', action: 'TAMPER', entity_type: 'config', entity_id: 'global', performed_by: 'super-1', actor_role: 'super_admin', user_id: 'super-1', details: 'x', created_at: now } })).status, 403);
      assert.equal((await fsReq('DELETE', 'cms_audit_logs/log-1', { token: tSuper })).status, 403);
      assert.equal((await fsReq('DELETE', 'cms_audit_logs/log-1', { token: tAdmin })).status, 403);
    }],
    ['14. Makanan nonaktif (is_active: false) ditolak untuk user biasa (403), tapi boleh dibaca staf CMS (200)', async () => {
      assert.equal((await fsReq('GET', 'foods/102', { token: tUser1 })).status, 403);
      assert.equal((await fsReq('GET', 'foods/101', { token: tUser1 })).status, 200);
      assert.equal((await fsReq('GET', 'foods/102', { token: tAdmin })).status, 200);
    }],
    ['15. Validasi meals.items[]: payload item cacat ditolak (403), payload item valid diizinkan (200)', async () => {
      const badMeal = await fsReq('PATCH', 'users/user-1/meals/501', {
        token: tUser1,
        body: {
          id: 501, meal_type: 'lunch', consumed_at: now, consumed_date: '2026-11-28',
          items: [{ evil: 'injection' }],
          totals: { calories_kcal: 200, protein_g: 10, carbs_g: 20, fat_g: 5 },
          created_at: now,
        },
      });
      assert.equal(badMeal.status, 403);

      const goodMeal = await fsReq('PATCH', 'users/user-1/meals/502', {
        token: tUser1,
        body: {
          id: 502, meal_type: 'lunch', consumed_at: now, consumed_date: '2026-11-28',
          items: [{ id: 1, food_id: 101, food_name: 'Nasi Putih', portion_grams: 150, calories_kcal: 195, protein_g: 4, carbs_g: 42, fat_g: 0.4, source: 'TKPI', detection_confidence: 0.92 }],
          totals: { calories_kcal: 195, protein_g: 4, carbs_g: 42, fat_g: 0.4 },
          created_at: now,
        },
      });
      assert.equal(goodMeal.status, 200);
    }],
    ['16. Audit log forgery: spoofing actor_role atau client timestamp palsu ditolak (403)', async () => {
      const spoofRole = await fsReq('PATCH', 'cms_audit_logs/forged-1', {
        token: tAdmin,
        body: {
          id: 'forged-1', action: 'FAKE', entity_type: 'config', entity_id: 'global',
          performed_by: 'admin-1', actor_role: 'super_admin', user_id: 'admin-1', details: 'Spoof', created_at: now,
        },
      });
      assert.equal(spoofRole.status, 403);
    }],
    ['17. Cross-owner media delete: Admin dilarang menghapus cms_media milik staf lain (403), pemilik boleh (200)', async () => {
      assert.equal((await fsReq('DELETE', 'cms_media/m-ed', { token: tAdmin })).status, 403);
      assert.equal((await fsReq('DELETE', 'cms_media/m-ed', { token: tEditor })).status, 200);
    }],
    ['18. Legacy food (name_en/serving_size_g/deactivation_reason) boleh diupdate Admin (200), field asing tetap ditolak (403)', async () => {
      const ok = await fsReq('PATCH', 'foods/legacy-1', {
        token: tAdmin,
        body: {
          id: 9001, name: 'Tempe Goreng', name_en: 'Fried Tempeh', serving_size_g: 120,
          deactivation_reason: 'legacy import updated', is_active: true,
        },
      });
      assert.equal(ok.status, 200, ok.text);

      const bad = await fsReq('PATCH', 'foods/legacy-1', {
        token: tAdmin,
        body: { id: 9001, name: 'Tempe Goreng', is_active: true, unknown_legacy_field: 'x' },
      });
      assert.equal(bad.status, 403, bad.text);
    }],
    ['19. Legacy article (reading_time_minutes) boleh diupdate Admin (200), field asing tetap ditolak (403)', async () => {
      const ok = await fsReq('PATCH', 'cms_articles/art-legacy', {
        token: tAdmin,
        body: { title: 'Legacy Artikel v2', status: 'draft', reading_time_minutes: 8, updated_at: now },
      });
      assert.equal(ok.status, 200, ok.text);

      const bad = await fsReq('PATCH', 'cms_articles/art-legacy', {
        token: tAdmin,
        body: { title: 'Legacy Artikel v2', status: 'draft', updated_at: now, unknown_article_field: 'x' },
      });
      assert.equal(bad.status, 403, bad.text);
    }],
    ['20. cms_media hanya boleh dibaca staf CMS: consumer ditolak (403), admin & editor diizinkan (200)', async () => {
      assert.equal((await fsReq('GET', 'cms_media/m-admin', { token: tUser1 })).status, 403);
      assert.equal((await fsReq('GET', 'cms_media/m-admin', { token: tAdmin })).status, 200);
      assert.equal((await fsReq('GET', 'cms_media/m-admin', { token: tEditor })).status, 200);
    }],
    ['21. meals.items[]: elemen non-map di slot mana pun ditolak (403), 4 item valid diizinkan (200)', async () => {
      const baseMeal = {
        meal_type: 'lunch', consumed_at: now, consumed_date: '2026-11-28',
        totals: { calories_kcal: 520, protein_g: 10.8, carbs_g: 112, fat_g: 1.2 },
        created_at: now,
      };
      // Non-map element in the LAST slot must still be rejected: every one of the
      // 30 slots is structurally enforced, not just the deep-validated slot 0.
      const badNonMap = await fsReq('PATCH', 'users/user-1/meals/601', {
        token: tUser1,
        body: { ...baseMeal, id: 601, items: [mealItem(1), mealItem(2), mealItem(3), 'bukan-map'] },
      });
      assert.equal(badNonMap.status, 403, badNonMap.text);

      const good4 = await fsReq('PATCH', 'users/user-1/meals/602', {
        token: tUser1,
        body: { ...baseMeal, id: 602, items: [mealItem(1), mealItem(2), mealItem(3), mealItem(4)] },
      });
      assert.equal(good4.status, 200, good4.text);
    }],
    ['22. Batas jumlah meals.items[]: 30 item diterima (200), 31 item ditolak (403), 0 item ditolak (403)', async () => {
      const baseMeal = {
        meal_type: 'dinner', consumed_at: now, consumed_date: '2026-11-28',
        totals: { calories_kcal: 600, protein_g: 20, carbs_g: 60, fat_g: 20 },
        created_at: now,
      };
      const full30 = await fsReq('PATCH', 'users/user-1/meals/603', {
        token: tUser1,
        body: { ...baseMeal, id: 603, items: Array.from({ length: 30 }, (_, i) => mealItem(i + 1)) },
      });
      assert.equal(full30.status, 200, full30.text);

      const over30 = await fsReq('PATCH', 'users/user-1/meals/604', {
        token: tUser1,
        body: { ...baseMeal, id: 604, items: Array.from({ length: 31 }, (_, i) => mealItem(i + 1)) },
      });
      assert.equal(over30.status, 403, over30.text);

      const empty = await fsReq('PATCH', 'users/user-1/meals/605', {
        token: tUser1,
        body: { ...baseMeal, id: 605, items: [] },
      });
      assert.equal(empty.status, 403, empty.text);
    }],
    ['23. Skema kanonik meals.items[0]: key tak dikenal ditolak (403), item valid di slot pertama diterima (200)', async () => {
      const baseMeal = {
        meal_type: 'breakfast', consumed_at: now, consumed_date: '2026-11-28',
        totals: { calories_kcal: 100, protein_g: 5, carbs_g: 10, fat_g: 3 },
        created_at: now,
      };
      const polluted = { ...mealItem(1), field_tak_dikenal: 'x' };
      const bad = await fsReq('PATCH', 'users/user-1/meals/606', {
        token: tUser1,
        body: { ...baseMeal, id: 606, items: [polluted, mealItem(2)] },
      });
      assert.equal(bad.status, 403, bad.text);

      const good = await fsReq('PATCH', 'users/user-1/meals/607', {
        token: tUser1,
        body: { ...baseMeal, id: 607, items: [mealItem(1), mealItem(2)] },
      });
      assert.equal(good.status, 200, good.text);
    }],
    ['24. meals.items[1] polluted ditolak (403) — proteksi schema pollution di slot >= 1', async () => {
      const baseMeal = {
        meal_type: 'lunch', consumed_at: now, consumed_date: '2026-11-28',
        totals: { calories_kcal: 200, protein_g: 10, carbs_g: 20, fat_g: 6 },
        created_at: now,
      };
      const polluted = { ...mealItem(2), injected_evil: 'boom' };
      const r = await fsReq('PATCH', 'users/user-1/meals/608', {
        token: tUser1,
        body: { ...baseMeal, id: 608, items: [mealItem(1), polluted] },
      });
      assert.equal(r.status, 403, r.text);
    }],
    ['25. Cross-owner cms_media update ditolak (403), pemilik boleh update (200)', async () => {
      await seed('cms_media/m-own', {
        id: 'm-own', file_name: 'a.webp', storage_path: 'cms-media/editor-1/a.webp',
        mime_type: 'image/webp', size_bytes: 2048, uploaded_by: 'editor-1', created_at: now,
      });
      const crossUpd = await fsReq('PATCH', 'cms_media/m-own', {
        token: tAdmin,
        body: {
          id: 'm-own', file_name: 'hijacked.webp', storage_path: 'cms-media/editor-1/a.webp',
          mime_type: 'image/webp', size_bytes: 2048, uploaded_by: 'editor-1', created_at: now,
        },
      });
      assert.equal(crossUpd.status, 403, crossUpd.text);

      const ownUpd = await fsReq('PATCH', 'cms_media/m-own', {
        token: tEditor,
        body: {
          id: 'm-own', file_name: 'renamed.webp', storage_path: 'cms-media/editor-1/a.webp',
          mime_type: 'image/webp', size_bytes: 2048, uploaded_by: 'editor-1', created_at: now,
        },
      });
      assert.equal(ownUpd.status, 200, ownUpd.text);
    }],
    ['26. Invalid range pada legacy foods (serving_size_g: 0) & articles (reading_time_minutes: -1) ditolak (403)', async () => {
      const badFood = await fsReq('PATCH', 'foods/101', {
        token: tAdmin,
        body: { name: 'Nasi Putih', is_active: true, serving_size_g: 0 },
      });
      assert.equal(badFood.status, 403, badFood.text);

      const badArt = await fsReq('PATCH', 'cms_articles/art-pub', {
        token: tAdmin,
        body: { title: 'Published', status: 'published', author_id: 'super-1', reading_time_minutes: -1, updated_at: now },
      });
      assert.equal(badArt.status, 403, badArt.text);
    }],
    ['27. Users uid/id update bypass & non-HTTPS photo_url ditolak (403)', async () => {
      const spoofUid = await fsReq('PATCH', 'users/user-no-uid', {
        token: tUserNoUid,
        body: {
          uid: 'super-1', email: 'nouid@gmail.com', full_name: 'Legacy No UID',
          role: 'user', status: 'active', is_active: true, created_at: now, updated_at: now,
        },
      });
      assert.equal(spoofUid.status, 403, spoofUid.text);

      const badIdType = await fsReq('PATCH', 'users/user-no-uid', {
        token: tUserNoUid,
        body: {
          id: 'bukan-integer-bloat', email: 'nouid@gmail.com', full_name: 'Legacy No UID',
          role: 'user', status: 'active', is_active: true, created_at: now, updated_at: now,
        },
      });
      assert.equal(badIdType.status, 403, badIdType.text);

      const badPhoto = await fsReq('PATCH', 'users/user-1', {
        token: tUser1,
        body: {
          uid: 'user-1', email: 'u1@gmail.com', full_name: 'User Satu',
          photo_url: 'javascript:alert(1)',
          role: 'user', status: 'active', is_active: true, created_at: now, updated_at: now,
        },
      });
      assert.equal(badPhoto.status, 403, badPhoto.text);
    }],
    ['28. Audit log blinding (ID zzzz...), payload bloat new_role & cross-role action forgery ditolak (403)', async () => {
      const blinding = await createAuditLog(tEditor, 'zzzz-blinding-9999999999', {
        action: 'ARTICLE_UPSERT', entity_type: 'article', entity_id: 'art-1',
        performed_by: 'editor-1', actor_role: 'content_editor', user_id: 'editor-1', details: 'Blinding',
      });
      assert.equal(blinding.status, 403, blinding.text);

      const bloat = await createAuditLog(tEditor, `log-${Date.now()}-bloat01`, {
        action: 'ARTICLE_UPSERT', entity_type: 'article', entity_id: 'art-1',
        performed_by: 'editor-1', actor_role: 'content_editor', user_id: 'editor-1', details: 'Bloat',
        new_role: 'x'.repeat(500),
      });
      assert.equal(bloat.status, 403, bloat.text);

      const forgedConfig = await createAuditLog(tEditor, `log-${Date.now()}-forge01`, {
        action: 'SYSTEM_CONFIG_UPDATE', entity_type: 'config', entity_id: 'global',
        performed_by: 'editor-1', actor_role: 'content_editor', user_id: 'super-1', details: 'Fake config change',
      });
      assert.equal(forgedConfig.status, 403, forgedConfig.text);
    }],
    ['29. cms_articles integrity: non-string content_markdown, non-HTTPS cover_image_url & cross-author overwrite ditolak (403)', async () => {
      const badContent = await fsReq('PATCH', 'cms_articles/art-bad-type', {
        token: tAdmin,
        body: { title: 'Bad Type', status: 'draft', content_markdown: 99999, author_id: 'admin-1', updated_at: now },
      });
      assert.equal(badContent.status, 403, badContent.text);

      const badCover = await fsReq('PATCH', 'cms_articles/art-bad-url', {
        token: tAdmin,
        body: { title: 'Bad URL', status: 'draft', cover_image_url: 'javascript:alert(1)', author_id: 'admin-1', updated_at: now },
      });
      assert.equal(badCover.status, 403, badCover.text);

      const spoofAuthor = await fsReq('PATCH', 'cms_articles/art-spoof', {
        token: tEditor,
        body: { title: 'Spoofed', status: 'draft', author_id: 'super-1', content_markdown: 'Halo', updated_at: now },
      });
      assert.equal(spoofAuthor.status, 403, spoofAuthor.text);

      const overwriteOtherDraft = await fsReq('PATCH', 'cms_articles/art-super-draft', {
        token: tEditor,
        body: { title: 'Hijacked', status: 'draft', author_id: 'super-1', content_markdown: 'Hijack', updated_at: now },
      });
      assert.equal(overwriteOtherDraft.status, 403, overwriteOtherDraft.text);

      const overwriteOtherPublished = await fsReq('PATCH', 'cms_articles/art-pub', {
        token: tEditorPub,
        body: { title: 'Hijacked Pub', status: 'published', author_id: 'super-1', content_markdown: 'Hijack', updated_at: now },
      });
      assert.equal(overwriteOtherPublished.status, 403, overwriteOtherPublished.text);

      const goodHttpsCover = await fsReq('PATCH', 'cms_articles/art-good-url', {
        token: tEditor,
        body: {
          title: 'Artikel Valid', status: 'draft', author_id: 'editor-1',
          content_markdown: 'Konten edukasi valid', cover_image_url: 'https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/public/cms-public-media/a.webp',
          updated_at: now,
        },
      });
      assert.equal(goodHttpsCover.status, 200, goodHttpsCover.text);
    }],
    ['30. Super Admin boleh moderasi delete cms_media milik staf lain (200), signed_url tetap ditolak (403)', async () => {
      assert.equal((await fsReq('DELETE', 'cms_media/m-ed-2', { token: tSuper })).status, 200);
      const badSigned = await fsReq('PATCH', 'cms_media/m-bad-signed', {
        token: tEditor,
        body: {
          id: 'm-bad-signed', file_name: 'x.webp', storage_path: 'cms-media/editor-1/x.webp',
          mime_type: 'image/webp', size_bytes: 1024, uploaded_by: 'editor-1',
          signed_url: 'https://evil.token', created_at: now,
        },
      });
      assert.equal(badSigned.status, 403, badSigned.text);
    }],
    ['31. STAFF_ROLE_UPDATE mengizinkan promosi akun pending_profile -> active staff (200), tolak status suspended (403)', async () => {
      const actor = { uid: 'super-1', role: 'super_admin' };
      const okPromote = await commitAccountChange(
        tSuper,
        actor,
        'user-pending',
        { role: 'staff', status: 'active', permissions: [], is_profile_complete: true },
        { action: 'STAFF_ROLE_UPDATE', new_role: 'staff', new_permissions: [] },
      );
      assert.equal(okPromote.status, 200, okPromote.text);

      const badPromote = await commitAccountChange(
        tSuper,
        actor,
        'user-pending',
        { role: 'admin', status: 'suspended', permissions: [], is_profile_complete: true },
        { action: 'STAFF_ROLE_UPDATE', new_role: 'admin', new_permissions: [] },
      );
      assert.equal(badPromote.status, 403, badPromote.text);
    }],
    ['32. Server-side MFA enforcement: admin/super_admin dengan mfa_enforced=true ditolak tanpa sign_in_second_factor (403) dan diterima dengan TOTP (200)', async () => {
      await seed('users/admin-mfa', {
        uid: 'admin-mfa', email: 'mfa.admin@oopsieeats.com', full_name: 'Admin MFA',
        role: 'admin', status: 'active', is_active: true, mfa_enforced: true, created_at: now, updated_at: now,
      });
      const tNoSecondFactor = makeEmulatorJwt('admin-mfa', 'mfa.admin@oopsieeats.com');
      const tWithTotp = makeEmulatorJwt('admin-mfa', 'mfa.admin@oopsieeats.com', {
        firebase: { sign_in_second_factor: 'totp' },
      });

      assert.equal((await fsReq('GET', 'users/user-1', { token: tNoSecondFactor })).status, 403);
      assert.equal((await fsReq('GET', 'cms_audit_logs/log-1', { token: tNoSecondFactor })).status, 403);
      assert.equal((await fsReq('GET', 'users/user-1', { token: tWithTotp })).status, 200);
      assert.equal((await fsReq('GET', 'cms_audit_logs/log-1', { token: tWithTotp })).status, 200);
    }],
    ['33. Anti-tampering mfa_enforced: self-create dengan mfa_enforced dan owner self-disable mfa_enforced ditolak (403)', async () => {
      const tNewUser = makeEmulatorJwt('new-user-mfa', 'newmfa@gmail.com');
      const badCreate = await fsReq('PATCH', 'users/new-user-mfa', {
        token: tNewUser,
        body: {
          uid: 'new-user-mfa', email: 'newmfa@gmail.com', full_name: 'New User',
          role: 'user', status: 'active', is_active: true, mfa_enforced: false, created_at: now, updated_at: now,
        },
      });
      assert.equal(badCreate.status, 403, badCreate.text);

      const tWithTotp = makeEmulatorJwt('admin-mfa', 'mfa.admin@oopsieeats.com', {
        firebase: { sign_in_second_factor: 'totp' },
      });
      const selfDisableMfa = await fsReq('PATCH', 'users/admin-mfa', {
        token: tWithTotp,
        body: {
          uid: 'admin-mfa', email: 'mfa.admin@oopsieeats.com', full_name: 'Admin MFA',
          role: 'admin', status: 'active', is_active: true, mfa_enforced: false, created_at: now, updated_at: now,
        },
      });
      assert.equal(selfDisableMfa.status, 403, selfDisableMfa.text);
    }],
    ['34. Akun berstatus deleted tidak dapat diaktifkan kembali atau dipromosikan oleh Admin/Super Admin (403)', async () => {
      await seed('users/user-deleted', {
        uid: 'user-deleted', email: 'del@gmail.com', full_name: 'Deleted User',
        role: 'user', status: 'deleted', is_active: false, created_at: now, updated_at: now,
      });
      const reviveByAdmin = await commitAccountChange(
        tAdmin,
        { uid: 'admin-1', role: 'admin' },
        'user-deleted',
        { status: 'active', is_active: true },
        { action: 'USER_ACTIVATE' },
      );
      assert.equal(reviveByAdmin.status, 403, reviveByAdmin.text);

      const promoteBySuper = await commitAccountChange(
        tSuper,
        { uid: 'super-1', role: 'super_admin' },
        'user-deleted',
        { role: 'admin', status: 'active', permissions: [], is_profile_complete: true },
        { action: 'STAFF_ROLE_UPDATE', new_role: 'admin', new_permissions: [] },
      );
      assert.equal(promoteBySuper.status, 403, promoteBySuper.text);
    }],
    ['35. cms_media bucket <-> prefix mismatch dan karakter ilegal pada storage_path ditolak (403), pasangan valid diterima (200)', async () => {
      const mismatch = await fsReq('PATCH', 'cms_media/m-mismatch', {
        token: tEditor,
        body: {
          id: 'm-mismatch', file_name: 'a.webp', bucket: 'cms-public-media',
          storage_path: 'cms-media/editor-1/a.webp', mime_type: 'image/webp',
          size_bytes: 1024, uploaded_by: 'editor-1', created_at: now,
        },
      });
      assert.equal(mismatch.status, 403, mismatch.text);

      const badChars = await fsReq('PATCH', 'cms_media/m-space', {
        token: tEditor,
        body: {
          id: 'm-space', file_name: 'a.webp', bucket: 'food-history-images',
          storage_path: 'cms-media/editor-1/evil file.webp', mime_type: 'image/webp',
          size_bytes: 1024, uploaded_by: 'editor-1', created_at: now,
        },
      });
      assert.equal(badChars.status, 403, badChars.text);

      const validPublic = await fsReq('PATCH', 'cms_media/m-pub-ok', {
        token: tEditor,
        body: {
          id: 'm-pub-ok', file_name: 'cover.webp', bucket: 'cms-public-media',
          storage_path: 'cms-public-media/editor-1/cover.webp',
          public_url: 'https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/public/cms-public-media/cms-public-media/editor-1/cover.webp',
          mime_type: 'image/webp', size_bytes: 2048, uploaded_by: 'editor-1', created_at: now,
        },
      });
      assert.equal(validPublic.status, 200, validPublic.text);
    }],
    ['36. cms_articles created_at immutable: mengubah created_at pada artikel eksisting ditolak (403)', async () => {
      await seed('cms_articles/art-immut', {
        title: 'Artikel Immut', status: 'draft', author_id: 'editor-1', created_at: now, updated_at: now,
      });
      const backdate = await fsReq('PATCH', 'cms_articles/art-immut', {
        token: tAdmin,
        body: {
          title: 'Artikel Immut v2', status: 'draft', author_id: 'editor-1',
          created_at: '2020-01-01T00:00:00.000Z', updated_at: now,
        },
      });
      assert.equal(backdate.status, 403, backdate.text);
    }],
    ['37. MFA self-audit log: editor boleh mencatat MFA_ENROLLED milik sendiri (200), dilarang atas nama user lain (403)', async () => {
      const ownMfaLog = await createAuditLog(tEditor, `log-${Date.now()}-mfaown1`, {
        action: 'MFA_ENROLLED', entity_type: 'user', entity_id: 'editor-1',
        performed_by: 'editor-1', actor_role: 'content_editor', user_id: 'editor-1', details: 'Aktifkan TOTP',
      });
      assert.equal(ownMfaLog.status, 200, ownMfaLog.text);

      const spoofMfaLog = await createAuditLog(tEditor, `log-${Date.now()}-mfaspoof`, {
        action: 'MFA_ENROLLED', entity_type: 'user', entity_id: 'super-1',
        performed_by: 'editor-1', actor_role: 'content_editor', user_id: 'super-1', details: 'Spoof',
      });
      assert.equal(spoofMfaLog.status, 403, spoofMfaLog.text);
    }],
  ];

  let passed = 0;
  for (const [name, fn] of cases) {
    await fn();
    console.log(`PASS: ${name}`);
    passed++;
  }
  console.log(`\nALL FIRESTORE EMULATOR SECURITY RULES TESTS PASSED: ${passed}/${cases.length}`);
}

runTests().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
