import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { z } from 'https://esm.sh/zod@3.24.2';
import { authenticateCmsRequest, fetchFirestoreUserFields } from '../_shared/firebaseAuth.ts';
import {
  authorizeSyncStaffActor,
  buildCorsHeaders,
  computeSyncedStaffPermissions,
  decodeFirestoreActor,
  parseAllowedOrigins,
  RECENT_AUTH_MAX_AGE_SECONDS,
} from '../_shared/securityCore.ts';

const FIREBASE_PROJECT_ID = (Deno.env.get('FIREBASE_PROJECT_ID') ?? '').trim();
const FIREBASE_PROJECT_NUMBER = (Deno.env.get('FIREBASE_PROJECT_NUMBER') ?? '').trim();
const ENFORCE_APP_CHECK = (Deno.env.get('ENFORCE_APP_CHECK') || '').toLowerCase() === 'true';
const ALLOWED_ORIGINS = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));

// Allow 60s network grace beyond the 5-minute Firestore recent-login window
const SYNC_RECENT_AUTH_WINDOW_SECONDS = RECENT_AUTH_MAX_AGE_SECONDS + 60;

// Strictly accept ONLY targetUid; reject any client-supplied role/permissions
const syncRequestSchema = z.object({
  targetUid: z.string().trim().regex(/^[a-zA-Z0-9_-]{4,128}$/, 'Invalid targetUid'),
}).strict();

function jsonResponse(
  corsHeaders: Record<string, string>,
  status: number,
  body: Record<string, unknown>,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req.headers.get('Origin'), ALLOWED_ORIGINS);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse(corsHeaders, 405, { error: 'Method not allowed' });
  }
  if (!FIREBASE_PROJECT_ID) {
    return jsonResponse(corsHeaders, 500, { error: 'Konfigurasi FIREBASE_PROJECT_ID belum disetel pada server.' });
  }

  try {
    // 1. Cryptographically verify Firebase ID Token (RS256, iss, aud, exp, recent auth_time, email_verified, MFA)
    //    and fetch authoritative actor profile from Firestore
    const authResult = await authenticateCmsRequest(req, {
      firebaseProjectId: FIREBASE_PROJECT_ID,
      maxSessionAgeSeconds: SYNC_RECENT_AUTH_WINDOW_SECONDS,
      enforceAppCheck: ENFORCE_APP_CHECK,
      firebaseProjectNumber: FIREBASE_PROJECT_NUMBER,
    });
    if (!authResult.ok) {
      return jsonResponse(corsHeaders, authResult.status, { error: authResult.error });
    }
    const { firebaseToken, actor } = authResult.auth;

    const actorAuthz = authorizeSyncStaffActor(actor);
    if (!actorAuthz.allowed) {
      return jsonResponse(corsHeaders, actorAuthz.status, {
        error: actorAuthz.error ?? 'Hanya super_admin aktif yang diizinkan.',
      });
    }

    // 2. Strictly validate request body with Zod (rejects client-injected role/permissions)
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return jsonResponse(corsHeaders, 400, { error: 'Payload JSON tidak valid.' });
    }
    const parsed = syncRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(corsHeaders, 400, { error: 'Invalid targetUid' });
    }
    const { targetUid } = parsed.data;

    // 3. Read authoritative target document directly from Firestore (fail-closed decoding)
    const targetFields = await fetchFirestoreUserFields(FIREBASE_PROJECT_ID, targetUid, firebaseToken);
    const target = decodeFirestoreActor(targetFields ?? undefined);
    if (!target) {
      return jsonResponse(corsHeaders, 404, { error: 'Target user not found in Firestore' });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(corsHeaders, 500, { error: 'Server Supabase configuration missing' });
    }
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const isCmsMediaStaffRole =
      target.role === 'super_admin' || target.role === 'admin' || target.role === 'content_editor';

    if (!isCmsMediaStaffRole || target.status !== 'active' || !target.isActive) {
      const { error } = await adminClient.from('cms_staff').delete().eq('uid', targetUid);
      if (error) {
        console.error('[sync-cms-staff] delete failed:', error.message);
        return jsonResponse(corsHeaders, 500, { error: 'Failed to revoke cms_staff entry' });
      }
      return jsonResponse(corsHeaders, 200, {
        ok: true,
        action: 'removed',
        targetUid,
        syncedRole: target.role,
        syncedPermissions: [],
      });
    }

    const sanitizedPermissions = computeSyncedStaffPermissions(target.role, target.permissions);

    const { error } = await adminClient.from('cms_staff').upsert(
      {
        uid: targetUid,
        role: target.role,
        permissions: sanitizedPermissions,
      },
      { onConflict: 'uid' },
    );

    if (error) {
      console.error('[sync-cms-staff] upsert failed:', error.message);
      return jsonResponse(corsHeaders, 500, { error: 'Failed to sync cms_staff permissions' });
    }

    return jsonResponse(corsHeaders, 200, {
      ok: true,
      action: 'upserted',
      targetUid,
      syncedRole: target.role,
      syncedPermissions: sanitizedPermissions,
    });
  } catch (err) {
    console.error('[sync-cms-staff] unexpected error:', err);
    return jsonResponse(corsHeaders, 500, { error: 'Sinkronisasi izin staf gagal.' });
  }
});
