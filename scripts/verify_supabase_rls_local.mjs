#!/usr/bin/env node
/**
 * OopsieEats — Supabase Storage RLS runtime verification (LOCAL Docker stack).
 *
 * Non-production ONLY: targets a local Supabase stack (default http://127.0.0.1:54321).
 * Runs the shared suite in scripts/supabase_rls_test_cases.mjs (20+ cases).
 *
 * TOKEN MODES (always printed, never blurred):
 *   MODE=auto       (default) REAL if TEST_FIREBASE_ID_TOKEN_USER_A is set, else SYNTHETIC
 *   MODE=synthetic  HS256 JWT signed with the LOCAL stack's JWT secret; claims mimic a
 *                   Firebase ID token (iss/aud/sub) so the SAME policy SQL is exercised.
 *                   Labeled MODE: SYNTHETIC — this is NOT real Firebase signature verification.
 *   MODE=real       Real Firebase ID tokens (TEST_FIREBASE_ID_TOKEN_USER_A/_B) verified by
 *                   the local stack's third-party Firebase auth (project nutriview-943cd).
 *
 * Env (all optional with defaults for the local stack):
 *   SUPABASE_LOCAL_URL, SUPABASE_LOCAL_ANON_KEY, SUPABASE_LOCAL_SERVICE_ROLE_KEY,
 *   TEST_FIREBASE_ID_TOKEN_USER_A/_B, TEST_UID_USER_A/_B
 *
 * Usage:
 *   node scripts/verify_supabase_rls_local.mjs                 # auto mode
 *   MODE=synthetic node scripts/verify_supabase_rls_local.mjs  # force synthetic
 */

'use strict';

import crypto from 'node:crypto';

const { runSupabaseRlsSuite, summarize } = await import('./supabase_rls_test_cases.mjs');

const LOCAL_URL = process.env.SUPABASE_LOCAL_URL || 'http://127.0.0.1:54321';
const ANON_KEY =
  process.env.SUPABASE_LOCAL_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE_KEY =
  process.env.SUPABASE_LOCAL_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const JWT_SECRET = process.env.SUPABASE_LOCAL_JWT_SECRET || 'super-secret-jwt-token-with-at-least-32-characters-long';
const FIREBASE_PROJECT = process.env.FIREBASE_PROJECT_ID || 'nutriview-943cd';
const BUCKET = process.env.STAGING_SUPABASE_BUCKET || 'food-history-images';
const UID_A = process.env.TEST_UID_USER_A || 'e2e-user-a-local';
const UID_B = process.env.TEST_UID_USER_B || 'e2e-user-b-local';

// ---- hard local-only guard -------------------------------------------------
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(LOCAL_URL)) {
  console.error(`[ABORT] verify_supabase_rls_local.mjs refuses non-local URL: ${LOCAL_URL}`);
  process.exit(1);
}
if (LOCAL_URL.includes('rnfvudxqcwcwilcyicow')) {
  console.error('[ABORT] Production Supabase reference detected — refusing to run.');
  process.exit(1);
}

// ---- token construction ----------------------------------------------------
function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}
function syntheticToken(uid) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({
    iss: `https://securetoken.google.com/${FIREBASE_PROJECT}`,
    aud: FIREBASE_PROJECT,
    sub: uid,
    user_id: uid,
    role: 'authenticated',
    email_verified: true,
    auth_time: now,
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

let mode = (process.env.MODE || 'auto').toLowerCase();
const realA = process.env.TEST_FIREBASE_ID_TOKEN_USER_A;
const realB = process.env.TEST_FIREBASE_ID_TOKEN_USER_B;
if (mode === 'auto') mode = realA && realB ? 'real' : 'synthetic';
if (mode === 'real' && (!realA || !realB)) {
  console.error('[BLOCKED] MODE=real but TEST_FIREBASE_ID_TOKEN_USER_A/_B missing.');
  process.exit(2);
}

const tokenA = mode === 'real' ? () => realA : () => syntheticToken(UID_A);
const tokenB = mode === 'real' ? () => realB : () => syntheticToken(UID_B);
const modeLabel = `LOCAL-STACK (${LOCAL_URL}) / TOKEN: ${mode === 'real' ? 'REAL-FIREBASE-ID-TOKEN' : 'SYNTHETIC-JWT (NOT real Firebase signature verification)'}`;

console.log(`OopsieEats local RLS suite — ${modeLabel}`);
console.log(`Bucket: ${BUCKET} | uidA=${UID_A} | uidB=${UID_B}`);

// ---- reachability ----------------------------------------------------------
try {
  const health = await fetch(`${LOCAL_URL}/storage/v1/version`);
  if (!health.ok && health.status !== 404) throw new Error(`status=${health.status}`);
} catch (err) {
  console.error(`[BLOCKED] Local Supabase stack not reachable at ${LOCAL_URL}: ${err.message}`);
  console.error('Start it: cd <supabase-local-dir> && npx supabase@latest start');
  process.exit(2);
}

function customSyntheticToken(overrides = {}, secret = JWT_SECRET) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({
    iss: `https://securetoken.google.com/${FIREBASE_PROJECT}`,
    aud: FIREBASE_PROJECT,
    sub: UID_A,
    user_id: UID_A,
    role: 'authenticated',
    email_verified: true,
    auth_time: now,
    iat: now,
    exp: now + 3600,
    ...overrides,
  });
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

const badTokens =
  mode === 'synthetic'
    ? {
        malformed: 'not-a-valid-jwt',
        badSignature: customSyntheticToken({}, 'wrong-secret-key-that-must-fail-verification'),
        expired: customSyntheticToken({ iat: 1000, exp: 2000 }),
        wrongIssuer: customSyntheticToken({ iss: 'https://evil.example.com/fake-project' }),
        wrongAudience: customSyntheticToken({ aud: 'wrong-firebase-project' }),
        emptySub: customSyntheticToken({ sub: '', user_id: '' }),
      }
    : null;

const suite = await runSupabaseRlsSuite({
  url: LOCAL_URL,
  anonKey: ANON_KEY,
  serviceKey: SERVICE_KEY,
  bucket: BUCKET,
  uidA: UID_A,
  uidB: UID_B,
  tokenA,
  tokenB,
  badTokens,
  modeLabel,
});

process.exit(summarize(suite));
