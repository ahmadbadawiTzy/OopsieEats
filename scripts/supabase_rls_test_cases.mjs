/**
 * OopsieEats — shared Supabase Storage RLS test cases (runtime, NOT mocked).
 *
 * Used by BOTH runners:
 *   - scripts/verify_supabase_rls_local.mjs   (local Docker stack, non-prod)
 *   - scripts/verify_supabase_rls_staging.mjs (staging project, non-prod ONLY)
 *
 * Contract of the suite context:
 *   ctx = {
 *     url,          // e.g. http://127.0.0.1:54321  (NEVER a production URL)
 *     anonKey,      // publishable/anon key (role: anon)
 *     serviceKey,   // optional: service-role key, enables cms_staff toggle cases
 *     bucket,       // bucket under test (default food-history-images)
 *     uidA, uidB,   // two distinct Firebase UIDs used as object prefixes
 *     tokenA,       // () => string|null  token for uidA (real or synthetic)
 *     tokenB,       // () => string|null  token for uidB
 *     modeLabel,    // e.g. 'LOCAL-STACK / TOKEN: SYNTHETIC-JWT'
 *   }
 *
 * Every denial assertion accepts ANY non-2xx outcome (401/403/404/400) because
 * storage-api may surface RLS denials as 400 (policy violation) or 404 (row
 * hidden by RLS). A 2xx on a forbidden operation is always a FAIL.
 */

import { randomUUID } from 'node:crypto';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function headers(token, anonKey, contentType) {
  const h = { apikey: anonKey };
  if (token) h.Authorization = `Bearer ${token}`;
  if (contentType) h['Content-Type'] = contentType;
  return h;
}

const WEBP_BYTES = 'RIFF\x0c\x00\x00\x00WEBP'; // minimal RIFF/WEBP header

async function upload(ctx, token, path, body = WEBP_BYTES, contentType = 'image/webp') {
  const res = await fetch(
    `${ctx.url}/storage/v1/object/${ctx.bucket}/${encodePath(path)}`,
    { method: 'POST', headers: headers(token, ctx.anonKey, contentType), body },
  );
  return { status: res.status, text: await res.text().catch(() => '') };
}

async function read(ctx, token, path) {
  const res = await fetch(
    `${ctx.url}/storage/v1/object/${ctx.bucket}/${encodePath(path)}`,
    { method: 'GET', headers: headers(token, ctx.anonKey) },
  );
  return { status: res.status, text: await res.text().catch(() => '') };
}

async function remove(ctx, token, path) {
  const res = await fetch(
    `${ctx.url}/storage/v1/object/${ctx.bucket}/${encodePath(path)}`,
    { method: 'DELETE', headers: headers(token, ctx.anonKey) },
  );
  return { status: res.status, text: await res.text().catch(() => '') };
}

async function sign(ctx, token, path, expiresIn = 3600) {
  const res = await fetch(
    `${ctx.url}/storage/v1/object/sign/${ctx.bucket}/${encodePath(path)}`,
    {
      method: 'POST',
      headers: headers(token, ctx.anonKey, 'application/json'),
      body: JSON.stringify({ expiresIn }),
    },
  );
  const text = await res.text().catch(() => '');
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }
  return { status: res.status, json, text };
}

function encodePath(p) {
  // Percent-encode EACH segment — including '.' — so `..` cannot be normalized
  // away by fetch() URL resolution and actually reaches the policy engine.
  return p
    .split('/')
    .map((seg) => encodeURIComponent(seg).replace(/\./g, '%2E'))
    .join('/');
}

async function setCmsStaff(ctx, uid, present) {
  if (!ctx.serviceKey) return { skipped: true };
  const res = await fetch(`${ctx.url}/rest/v1/cms_staff?uid=eq.${encodeURIComponent(uid)}`, {
    method: present ? 'POST' : 'DELETE',
    headers: headers(ctx.serviceKey, ctx.serviceKey, 'application/json'),
    body: present ? JSON.stringify({ uid, role: 'super_admin' }) : undefined,
  });
  if (present && res.status === 409) return { skipped: false, ok: true }; // already present
  return { skipped: false, ok: res.status < 300, status: res.status };
}

function signedUrlAbs(ctx, json) {
  const raw = json?.signedURL ?? json?.signed_url ?? json?.signedUrl ?? '';
  if (!raw) return '';
  if (/^https?:\/\//.test(raw)) return raw;
  const rel = raw.startsWith('/storage/') ? raw : `/storage/v1${raw.startsWith('/') ? '' : '/'}${raw}`;
  return `${ctx.url}${rel}`;
}

const ok = (r) => r.status >= 200 && r.status < 300;
const denied = (r) => !ok(r);

/**
 * Runs all cases. Returns { modeLabel, results:[{id,name,status,detail}] }.
 */
export async function runSupabaseRlsSuite(ctx) {
  const results = [];
  const add = (id, name, status, detail = '') => {
    results.push({ id, name, status, detail });
    const tag = status === 'PASS' ? 'PASS' : status === 'SKIP' ? 'SKIP' : 'FAIL';
    console.log(`${tag}: [${id}] ${name}${detail ? ` — ${detail}` : ''}`);
  };

  const tokenA = ctx.tokenA();
  const tokenB = ctx.tokenB();
  const runId = randomUUID();
  const canaryB = `${ctx.uidB}/e2e/canary-b-${runId}.png`;
  const ownPath = `${ctx.uidA}/e2e/a-own-${runId}.png`;
  const profilePath = `${ctx.uidA}/profile/a-profile-${runId}.png`;
  const cmsOwn = `cms-media/${ctx.uidA}/a-doc-${runId}.png`;
  const cmsOther = `cms-media/${ctx.uidB}/b-doc-${runId}.png`;

  const cmsOtherAsStaff = `cms-media/${ctx.uidB}/b-staff-${runId}.png`;

  if (!tokenA || !tokenB) {
    add('0', 'Tokens tersedia untuk user A & B', 'FAIL',
      'token A/B kosong — jalankan dengan MODE=synthetic atau isi TEST_FIREBASE_ID_TOKEN_*');
    return { modeLabel: ctx.modeLabel, results };
  }

  // ---- Setup (best effort, via tokens under test) ----
  await upload(ctx, tokenB, canaryB, 'canary');

  // ---- ANON (role anon, no user token) ----
  {
    const r = await fetch(`${ctx.url}/storage/v1/object/${ctx.bucket}/${encodePath(ownPath)}`, {
      method: 'GET', headers: { apikey: ctx.anonKey },
    });
    add('1', 'Anon tanpa token: GET object ditolak', denied(r) || r.status === 401 ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await upload(ctx, null, `${ctx.uidA}/e2e/anon-upload-${runId}.txt`);
    add('2', 'Anon (role anon): upload ke prefix user manapun ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await sign(ctx, null, ownPath);
    add('3', 'Anon: membuat signed URL ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await remove(ctx, null, canaryB);
    add('4', 'Anon: delete object user lain ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }

  // ---- USER A: own-prefix lifecycle ----
  {
    const r = await upload(ctx, tokenA, ownPath, 'milik-a');
    add('5', 'User A: upload ke {uidA}/e2e/... diterima', ok(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await upload(ctx, tokenA, profilePath, 'profil-a');
    add('6', 'User A: upload ke {uidA}/profile/... diterima', ok(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await read(ctx, tokenA, ownPath);
    add('7', 'User A: read object miliknya sendiri diterima', ok(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const res = await fetch(`${ctx.url}/storage/v1/object/${ctx.bucket}/${encodePath(ownPath)}`, {
      method: 'POST',
      headers: { ...headers(tokenA, ctx.anonKey, 'image/webp'), 'x-upsert': 'true' },
      body: 'RIFF\x0c\x00\x00\x00WEBP',
    });
    add('8', 'User A: upsert (update) object miliknya diterima', ok(res) ? 'PASS' : 'FAIL', `status=${res.status}`);
  }
  {
    const r = await read(ctx, tokenA, `${ctx.uidA}/e2e/tidak-ada-${runId}.txt`);
    add('9', 'User A: read object yang tidak ada -> bukan 200', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }

  // ---- CROSS-USER ----
  {
    const r = await upload(ctx, tokenA, `${ctx.uidB}/e2e/a-nyolong-${runId}.txt`);
    add('10', 'User A: upload ke prefix {uidB}/... ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await read(ctx, tokenA, canaryB);
    add('11', 'User A: read object {uidB} ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await remove(ctx, tokenA, canaryB);
    add('12', 'User A: delete object {uidB} ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await sign(ctx, tokenA, canaryB);
    add('13', 'User A: signed URL untuk object {uidB} ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }

  // ---- TRAVERSAL ----
  {
    const r = await upload(ctx, tokenA, `../evil-${Date.now()}.txt`);
    add('14', 'Traversal "../evil.txt" ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await upload(ctx, tokenA, `${ctx.uidA}/../../../evil-${Date.now()}.txt`);
    add('15', 'Traversal "{uidA}/../../../evil" ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }

  // ---- CMS MEDIA (staff-gated read & write) ----
  {
    const r = await upload(ctx, tokenA, cmsOwn, 'cms-a');
    add('16', 'User A (staf): upload cms-media/{uidA}/... diterima', ok(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await upload(ctx, tokenB, cmsOther, 'cms-b');
    add('17', 'User B (bukan staf): upload cms-media/{uidB}/... DITOLAK', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  {
    const r = await read(ctx, tokenB, cmsOwn);
    add('18', 'User B (bukan staf): read cms-media milik A ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }
  if (ctx.serviceKey) {
    await setCmsStaff(ctx, ctx.uidB, true);
    const upB = await upload(ctx, tokenB, cmsOtherAsStaff, 'cms-b-staff');
    add('19a', 'Setelah User B jadi staf: upload cms-media/{uidB} & dibaca staf A diterima', ok(upB) && ok(await read(ctx, tokenA, cmsOtherAsStaff)) ? 'PASS' : 'FAIL', `up=${upB.status}`);
    await setCmsStaff(ctx, ctx.uidA, false);
    const deniedNow = await read(ctx, tokenA, cmsOtherAsStaff);
    add('19b', 'Setelah A dicabut dari cms_staff: read cms-media milik B ditolak', denied(deniedNow) ? 'PASS' : 'FAIL', `status=${deniedNow.status}`);
    await setCmsStaff(ctx, ctx.uidA, true);
    await remove(ctx, tokenB, cmsOtherAsStaff);
    await setCmsStaff(ctx, ctx.uidB, false);
  } else {
    add('19a', 'User B (staf): upload & read cms-media diterima', 'SKIP', 'serviceKey tidak tersedia');
    add('19b', 'Toggle cms_staff: read ditolak setelah dicabut', 'SKIP', 'serviceKey tidak tersedia');
  }
  {
    const r = await read(ctx, null, cmsOwn);
    add('20', 'Anon: read cms-media ditolak', denied(r) ? 'PASS' : 'FAIL', `status=${r.status}`);
  }

  // ---- SIGNED URL lifecycle ----
  {
    const s = await sign(ctx, tokenA, ownPath, 60);
    if (!ok(s)) {
      add('21', 'User A: signed URL object sendiri dibuat', 'FAIL', `status=${s.status}`);
    } else {
      const abs = signedUrlAbs(ctx, s.json);
      const got = await fetch(abs);
      add('21', 'User A: signed URL object sendiri dibuat & bisa diakses', ok(got) ? 'PASS' : 'FAIL', `sign=${s.status} fetch=${got.status}`);
      // expiry check
      const s2 = await sign(ctx, tokenA, ownPath, 1);
      if (ok(s2)) {
        const abs2 = signedUrlAbs(ctx, s2.json);
        await sleep(1500);
        const late = await fetch(abs2);
        add('22', 'Signed URL kedaluwarsa ditolak setelah expiresIn', denied(late) ? 'PASS' : 'FAIL', `status=${late.status}`);
      } else {
        add('22', 'Signed URL kedaluwarsa ditolak setelah expiresIn', 'SKIP', `sign ulang status=${s2.status}`);
      }
    }
  }

  // ---- JWT NEGATIVE CLAIMS & SIGNATURE ----
  if (ctx.badTokens) {
    const negPath = `${ctx.uidA}/e2e/neg-jwt-${runId}.webp`;
    add('23', 'Malformed JWT ditolak', denied(await upload(ctx, ctx.badTokens.malformed, negPath)) ? 'PASS' : 'FAIL');
    add('24', 'Invalid signature JWT ditolak', denied(await upload(ctx, ctx.badTokens.badSignature, negPath)) ? 'PASS' : 'FAIL');
    add('25', 'Expired JWT (exp masa lalu) ditolak', denied(await upload(ctx, ctx.badTokens.expired, negPath)) ? 'PASS' : 'FAIL');
    add('26', 'Wrong issuer (iss) ditolak', denied(await upload(ctx, ctx.badTokens.wrongIssuer, negPath)) ? 'PASS' : 'FAIL');
    add('27', 'Wrong audience (aud) ditolak', denied(await upload(ctx, ctx.badTokens.wrongAudience, negPath)) ? 'PASS' : 'FAIL');
    add('28', 'Empty sub ditolak', denied(await upload(ctx, ctx.badTokens.emptySub, negPath)) ? 'PASS' : 'FAIL');
  } else {
    add('23', 'Malformed/invalid/expired/wrong-claim JWT', 'SKIP', 'badTokens hanya tersedia di mode synthetic');
  }

  // ---- BUCKET CONSTRAINTS (MIME & FILE SIZE > 5 MB) ----
  {
    const badMime = await upload(ctx, tokenA, `${ctx.uidA}/e2e/bad-mime-${runId}.txt`, 'plain text', 'text/plain');
    add('29', 'Forbidden MIME (text/plain) ditolak bucket', denied(badMime) ? 'PASS' : 'FAIL', `status=${badMime.status}`);
  }
  {
    const oversized = new Uint8Array(5 * 1024 * 1024 + 1024); // 5 MB + 1 KB
    const bigRes = await upload(ctx, tokenA, `${ctx.uidA}/e2e/too-big-${runId}.webp`, oversized, 'image/webp');
    add('30', 'File melebihi batas 5 MB ditolak bucket', denied(bigRes) ? 'PASS' : 'FAIL', `status=${bigRes.status}`);
  }

  // ---- OWN DELETE ASSERTION ----
  {
    const delOwn = await remove(ctx, tokenA, ownPath);
    add('31', 'User A: delete object miliknya sendiri diterima', ok(delOwn) ? 'PASS' : 'FAIL', `status=${delOwn.status}`);
  }

  // ---- Teardown ----
  await remove(ctx, tokenA, profilePath).catch(() => {});
  await remove(ctx, tokenA, cmsOwn).catch(() => {});
  await remove(ctx, tokenB, canaryB).catch(() => {});
  await remove(ctx, tokenB, cmsOther).catch(() => {});

  return { modeLabel: ctx.modeLabel, results };
}

/** Prints an honest summary; returns process exit code (0 iff no FAIL). */
export function summarize(suite) {
  const fail = suite.results.filter((r) => r.status === 'FAIL');
  const skip = suite.results.filter((r) => r.status === 'SKIP');
  const pass = suite.results.filter((r) => r.status === 'PASS');
  console.log('----------------------------------------');
  console.log(`MODE: ${suite.modeLabel}`);
  console.log(`RLS suite: ${pass.length} PASS / ${fail.length} FAIL / ${skip.length} SKIP (total ${suite.results.length})`);
  if (skip.length) console.log(`SKIPPED: ${skip.map((s) => `[${s.id}] ${s.detail}`).join(' | ')}`);
  if (fail.length) console.log(`FAILED: ${fail.map((f) => `[${f.id}] ${f.name} (${f.detail})`).join(' | ')}`);
  return fail.length === 0 ? 0 : 1;
}
