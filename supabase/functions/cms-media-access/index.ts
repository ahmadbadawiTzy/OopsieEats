import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { createRemoteJWKSet, jwtVerify } from 'https://esm.sh/jose@5.9.6';

const FIREBASE_PROJECT_ID = Deno.env.get('FIREBASE_PROJECT_ID') || 'nutriview-943cd';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function decodeFirestoreString(field: Record<string, unknown> | undefined): string {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function decodeFirestoreStringArray(field: Record<string, unknown> | undefined): string[] {
  const values = (field?.arrayValue as { values?: Array<Record<string, unknown>> } | undefined)?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((entry) => (typeof entry?.stringValue === 'string' ? entry.stringValue : ''))
    .filter((v) => v.length > 0);
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ uid: string; email?: string }> {
  const { payload } = await jwtVerify(idToken, JWKS, {
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    audience: FIREBASE_PROJECT_ID,
  });
  const uid = typeof payload.sub === 'string' ? payload.sub : '';
  if (!uid) {
    throw new Error('Firebase token missing sub claim');
  }
  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

async function fetchFirestoreActor(
  uid: string,
  firebaseIdToken: string,
): Promise<{ role: string; status: string; permissions: string[] } | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${firebaseIdToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore lookup failed (${res.status}): ${errText}`);
  }
  const doc = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  const fields = doc.fields || {};
  return {
    role: decodeFirestoreString(fields.role) || 'user',
    status: decodeFirestoreString(fields.status) || 'active',
    permissions: decodeFirestoreStringArray(fields.permissions),
  };
}

function isSafeProfilePhotoPath(storagePath: string, targetUserId: string): boolean {
  if (!storagePath || !targetUserId || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  const normalized = storagePath.replace(/^\/+/, '');
  if (normalized.startsWith('cms-media/') || normalized.startsWith('cms-public-media/')) {
    return false;
  }
  const isProfileScoped =
    normalized.startsWith(`${targetUserId}/profile/`) ||
    normalized.startsWith(`users/${targetUserId}/profile/`);
  return isProfileScoped && /^[a-zA-Z0-9._/-]+$/.test(normalized);
}

function isSafeCmsStoragePath(storagePath: string, expectedOwnerUid?: string): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  const match = storagePath.match(/^(?:cms-media|cms-public-media)\/([a-zA-Z0-9_-]+)\/[a-zA-Z0-9._-]+$/);
  if (!match) return false;
  if (expectedOwnerUid && match[1] !== expectedOwnerUid) return false;
  return true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: 'Supabase server credentials not configured' }, 500);
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!tokenMatch) {
      return jsonResponse({ error: 'Missing Firebase Authorization Bearer token' }, 401);
    }
    const firebaseToken = tokenMatch[1].trim();
    let verified: { uid: string; email?: string };
    try {
      verified = await verifyFirebaseIdToken(firebaseToken);
    } catch {
      return jsonResponse({ error: 'Token Firebase tidak valid atau kedaluwarsa.' }, 401);
    }
    const actor = await fetchFirestoreActor(verified.uid, firebaseToken);

    if (!actor || actor.status !== 'active') {
      return jsonResponse({ error: 'Akun staf tidak aktif atau tidak ditemukan.' }, 403);
    }
    const isStaff = ['super_admin', 'admin', 'content_editor', 'staff'].includes(actor.role);
    if (!isStaff) {
      return jsonResponse({ error: 'Akses ditolak: bukan staf CMS.' }, 403);
    }

    const body = (await req.json()) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const canReadProfilePhotos =
      actor.role === 'super_admin' ||
      (actor.role === 'admin' && actor.permissions.includes('users:profile_photo.read'));

    if (action === 'sign-profile-photo') {
      if (!canReadProfilePhotos) {
        return jsonResponse({ error: 'Izin users:profile_photo.read diperlukan.' }, 403);
      }
      const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath.replace(/^\/+/, '') : '';
      const expiresIn = typeof body.expiresInSeconds === 'number'
        ? Math.min(Math.max(Math.floor(body.expiresInSeconds), 30), 300)
        : 120;

      if (!isSafeProfilePhotoPath(storagePath, targetUserId)) {
        return jsonResponse({ error: 'Path foto profil tidak valid.' }, 400);
      }

      const { data, error } = await supabaseAdmin.storage
        .from('food-history-images')
        .createSignedUrl(storagePath, expiresIn);

      if (error || !data?.signedUrl) {
        return jsonResponse({ error: error?.message || 'Gagal membuat signed URL foto profil.' }, 500);
      }
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
      return jsonResponse({ signedUrl: data.signedUrl, expiresAt });
    }

    if (action === 'sign-profile-photos-batch') {
      if (!canReadProfilePhotos) {
        return jsonResponse({ error: 'Izin users:profile_photo.read diperlukan.' }, 403);
      }
      const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
      const expiresIn = typeof body.expiresInSeconds === 'number'
        ? Math.min(Math.max(Math.floor(body.expiresInSeconds), 30), 300)
        : 120;

      const results: Record<string, { signedUrl: string; expiresAt: string }> = {};
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

      await Promise.all(
        items.map(async (raw) => {
          const item = raw as { targetUserId?: unknown; storagePath?: unknown };
          const targetUserId = typeof item?.targetUserId === 'string' ? item.targetUserId.trim() : '';
          const storagePath = typeof item?.storagePath === 'string' ? item.storagePath.replace(/^\/+/, '') : '';
          if (!isSafeProfilePhotoPath(storagePath, targetUserId)) return;
          const { data } = await supabaseAdmin.storage
            .from('food-history-images')
            .createSignedUrl(storagePath, expiresIn);
          if (data?.signedUrl) {
            results[targetUserId] = { signedUrl: data.signedUrl, expiresAt };
          }
        }),
      );

      return jsonResponse({ urls: results });
    }

    if (action === 'sign-media') {
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath.trim() : '';
      const expiresIn = typeof body.expiresInSeconds === 'number'
        ? Math.min(Math.max(Math.floor(body.expiresInSeconds), 60), 7200)
        : 3600;
      if (!isSafeCmsStoragePath(storagePath)) {
        return jsonResponse({ error: 'Path media tidak aman.' }, 400);
      }
      const { data, error } = await supabaseAdmin.storage
        .from('food-history-images')
        .createSignedUrl(storagePath, expiresIn);
      if (error || !data?.signedUrl) {
        return jsonResponse({ error: error?.message || 'Gagal membuat signed URL media.' }, 500);
      }
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
      return jsonResponse({ signedUrl: data.signedUrl, expiresAt });
    }

    if (action === 'upload-media') {
      const bucket = body.bucket === 'cms-public-media' ? 'cms-public-media' : 'food-history-images';
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
      const base64Data = typeof body.base64Data === 'string' ? body.base64Data : '';

      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        return jsonResponse({ error: 'Format file tidak didukung.' }, 400);
      }
      if (!isSafeCmsStoragePath(storagePath, verified.uid)) {
        return jsonResponse({ error: 'Path penyimpanan media tidak valid.' }, 400);
      }

      const binaryStr = atob(base64Data);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      if (bytes.byteLength === 0 || bytes.byteLength > 5 * 1024 * 1024) {
        return jsonResponse({ error: 'Ukuran file tidak valid (maks 5 MB).' }, 400);
      }

      const { error: uploadErr } = await supabaseAdmin.storage
        .from(bucket)
        .upload(storagePath, bytes, { contentType: mimeType, upsert: false });
      if (uploadErr) {
        return jsonResponse({ error: uploadErr.message }, 500);
      }

      if (bucket === 'cms-public-media') {
        const { data } = supabaseAdmin.storage.from('cms-public-media').getPublicUrl(storagePath);
        return jsonResponse({ storagePath, publicUrl: data.publicUrl });
      }
      const { data: signed, error: signErr } = await supabaseAdmin.storage
        .from('food-history-images')
        .createSignedUrl(storagePath, 3600);
      if (signErr || !signed?.signedUrl) {
        return jsonResponse({ error: signErr?.message || 'Gagal membuat signed URL.' }, 500);
      }
      return jsonResponse({
        storagePath,
        signedUrl: signed.signedUrl,
        expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      });
    }

    if (action === 'delete-media') {
      const bucket = body.bucket === 'cms-public-media' ? 'cms-public-media' : 'food-history-images';
      const storagePath = typeof body.storagePath === 'string' ? body.storagePath.trim() : '';
      if (!isSafeCmsStoragePath(storagePath, actor.role === 'super_admin' ? undefined : verified.uid)) {
        return jsonResponse({ error: 'Akses ditolak: Path media tidak valid.' }, 403);
      }
      const { error } = await supabaseAdmin.storage.from(bucket).remove([storagePath]);
      if (error) {
        return jsonResponse({ error: error.message }, 500);
      }
      return jsonResponse({ deleted: true, storagePath });
    }

    return jsonResponse({ error: `Action tidak dikenali: ${action}` }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal error';
    return jsonResponse({ error: message }, 500);
  }
});
