#!/usr/bin/env node
/**
 * OopsieEats — Supabase Storage RLS Runtime Verification (STAGING / NON-PROD ONLY)
 *
 * Runs the shared 23-case suite (scripts/supabase_rls_test_cases.mjs) against a
 * NON-PRODUCTION Supabase project that already has scripts/supabase_storage_rls.sql applied.
 *
 * HARD GUARD: refuses to run against the production reference (rnfvudxqcwcwilcyicow).
 *
 * Required env:
 *   STAGING_SUPABASE_URL, STAGING_SUPABASE_ANON_KEY,
 *   TEST_FIREBASE_ID_TOKEN_USER_A, TEST_FIREBASE_ID_TOKEN_USER_B,
 *   TEST_UID_USER_A, TEST_UID_USER_B
 * Optional env:
 *   STAGING_SUPABASE_SERVICE_ROLE_KEY  (enables cms_staff toggle cases 19a/19b; else honest SKIP)
 *   STAGING_SUPABASE_BUCKET            (default food-history-images)
 *
 * Never run this against production. Synthetic tokens are NOT accepted here:
 * staging verification is by definition a runtime test with real tokens.
 *
 * Usage: node scripts/verify_supabase_rls_staging.mjs
 */

'use strict';

const { runSupabaseRlsSuite, summarize } = await import('./supabase_rls_test_cases.mjs');

const url = process.env.STAGING_SUPABASE_URL;
const anonKey = process.env.STAGING_SUPABASE_ANON_KEY;
const tokenA = process.env.TEST_FIREBASE_ID_TOKEN_USER_A;
const tokenB = process.env.TEST_FIREBASE_ID_TOKEN_USER_B;
const uidA = process.env.TEST_UID_USER_A;
const uidB = process.env.TEST_UID_USER_B;
const serviceKey = process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || null;
const bucket = process.env.STAGING_SUPABASE_BUCKET || 'food-history-images';

const PROD_REF = 'rnfvudxqcwcwilcyicow';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: set STAGING_SUPABASE_URL, STAGING_SUPABASE_ANON_KEY, TEST_FIREBASE_ID_TOKEN_USER_A/B, TEST_UID_USER_A/B then run: node scripts/verify_supabase_rls_staging.mjs');
  process.exit(0);
}

// ---- hard production guard (checked BEFORE any network call) ----------------
if (url && url.includes(PROD_REF)) {
  console.error(`[ABORT] Refusing to run runtime mutation tests against production Supabase project ${PROD_REF}!`);
  process.exit(1);
}
if (url && /(^|\/\/)[a-z0-9-]+\.supabase\.co/i.test(url) === false && !/^https?:\/\//.test(url)) {
  console.error('[ABORT] STAGING_SUPABASE_URL is not a valid http(s) URL.');
  process.exit(1);
}

// ---- honest BLOCKED when prerequisites are missing --------------------------
const missing = [];
if (!url) missing.push('STAGING_SUPABASE_URL');
if (!anonKey) missing.push('STAGING_SUPABASE_ANON_KEY');
if (!tokenA) missing.push('TEST_FIREBASE_ID_TOKEN_USER_A');
if (!tokenB) missing.push('TEST_FIREBASE_ID_TOKEN_USER_B');
if (!uidA) missing.push('TEST_UID_USER_A');
if (!uidB) missing.push('TEST_UID_USER_B');
if (missing.length) {
  console.error(`[BLOCKED] Missing staging prerequisites: ${missing.join(', ')}.`);
  console.error('[BLOCKED] Staging project creation / token provisioning requires user approval — no local fallback is silently substituted.');
  process.exit(2);
}

// ---- reachability -----------------------------------------------------------
try {
  const health = await fetch(`${url}/storage/v1/version`);
  if (!health.ok && health.status !== 404) throw new Error(`status=${health.status}`);
} catch (err) {
  console.error(`[BLOCKED] Staging Supabase not reachable at ${url}: ${err.message}`);
  process.exit(2);
}

const modeLabel = `STAGING (host=${new URL(url).hostname}) / TOKEN: REAL-FIREBASE-ID-TOKEN${serviceKey ? '' : ' / SERVICE-KEY: ABSENT (cases 19a/19b SKIP)'}`;
console.log(`OopsieEats staging RLS suite — ${modeLabel}`);
console.log(`Bucket: ${bucket} | uidA=${uidA} | uidB=${uidB} | prod-guard: OK`);

const suite = await runSupabaseRlsSuite({
  url,
  anonKey,
  serviceKey,
  bucket,
  uidA,
  uidB,
  tokenA: () => tokenA,
  tokenB: () => tokenB,
  modeLabel,
});

process.exit(summarize(suite));
