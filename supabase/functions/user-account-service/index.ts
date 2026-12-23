import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.2';
import { verifyMobileAccountStatus, verifyMobileFirebaseJwt } from '../_shared/firebaseAuth.ts';
import {
  ALLOWED_MEDIA_MIMES,
  buildCorsHeaders,
  detectImageMagicBytes,
  isSafeFoodImagePath,
  isSafeProfilePhotoPath,
  MAX_BASE64_LENGTH,
  MAX_UPLOAD_BYTES,
  parseAllowedOrigins,
  RECENT_AUTH_MAX_AGE_SECONDS,
} from '../_shared/securityCore.ts';

const FIREBASE_PROJECT_ID = (Deno.env.get('FIREBASE_PROJECT_ID') ?? '').trim();
const FIREBASE_WEB_API_KEY = (Deno.env.get('FIREBASE_WEB_API_KEY') ?? '').trim();
const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
const ALLOWED_ORIGINS = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
const BUCKET = 'food-history-images';
const MAX_REQUEST_BODY_BYTES = MAX_BASE64_LENGTH + 8192;
const DELETE_ACCOUNT_RECENT_AUTH_SECONDS = RECENT_AUTH_MAX_AGE_SECONDS - 30; // 270s safety margin

const requestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upload-profile-photo'),
    mimeType: z.enum(ALLOWED_MEDIA_MIMES),
    base64Data: z.string().min(16).max(MAX_BASE64_LENGTH),
  }).strict(),
  z.object({
    action: z.literal('sign-profile-photo'),
    storagePath: z.string().trim().min(1).max(500),
    expiresInSeconds: z.number().int().min(300).max(3600).optional(),
  }).strict(),
  z.object({
    action: z.literal('delete-profile-photo'),
    storagePath: z.string().trim().min(1).max(500),
  }).strict(),
  z.object({
    action: z.literal('upload-food-image'),
    mealId: z.number().int().positive(),
    mimeType: z.enum(ALLOWED_MEDIA_MIMES),
    base64Data: z.string().min(16).max(MAX_BASE64_LENGTH),
  }).strict(),
  z.object({
    action: z.literal('sign-food-image'),
    storagePath: z.string().trim().min(1).max(500),
    expiresInSeconds: z.number().int().min(300).max(3600).optional(),
  }).strict(),
  z.object({
    action: z.literal('delete-food-image'),
    storagePath: z.string().trim().min(1).max(500),
  }).strict(),
  z.object({
    action: z.literal('delete-account-storage'),
  }).strict(),
  z.object({
    action: z.literal('delete-account'),
  }).strict(),
]);

function jsonResponse(
  corsHeaders: Record<string, string>,
  body: Record<string, unknown>,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function decodeBase64Strict(base64Data: string): Uint8Array | null {
  try {
    const clean = base64Data.replace(/\s+/g, '');
    if (!clean || clean.length > MAX_BASE64_LENGTH) return null;
    const binaryStr = atob(clean);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function listAllInFolder(
  supabaseAdmin: ReturnType<typeof createClient>,
  folderPath: string,
): Promise<Array<{ id: string | null; name: string }>> {
  const pageSize = 100;
  const allItems: Array<{ id: string | null; name: string }> = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET)
      .list(folderPath, { limit: pageSize, offset });
    if (error) {
      throw new Error(`Storage list failed for ${folderPath}: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    for (const item of data) {
      allItems.push({ id: item.id ?? null, name: item.name });
    }
    if (data.length < pageSize) break;
    offset += pageSize;
  }

  return allItems;
}

async function collectPathsUnderPrefix(
  supabaseAdmin: ReturnType<typeof createClient>,
  prefix: string,
): Promise<string[]> {
  const topLevelItems = await listAllInFolder(supabaseAdmin, prefix);
  const paths: string[] = [];

  for (const item of topLevelItems) {
    if (item.id === null && item.name) {
      const subPath = `${prefix}/${item.name}`;
      const subItems = await listAllInFolder(supabaseAdmin, subPath);
      for (const sub of subItems) {
        if (sub.name) {
          paths.push(`${subPath}/${sub.name}`);
        }
      }
    } else if (item.name) {
      paths.push(`${prefix}/${item.name}`);
    }
  }

  return paths;
}

async function deleteStorageForUid(
  supabaseAdmin: ReturnType<typeof createClient>,
  uid: string,
): Promise<number> {
  const [primaryPaths, legacyPaths] = await Promise.all([
    collectPathsUnderPrefix(supabaseAdmin, uid),
    collectPathsUnderPrefix(supabaseAdmin, `users/${uid}`),
  ]);
  const pathsToDelete = Array.from(new Set([...primaryPaths, ...legacyPaths]));

  if (pathsToDelete.length > 0) {
    const chunkSize = 100;
    for (let i = 0; i < pathsToDelete.length; i += chunkSize) {
      const chunk = pathsToDelete.slice(i, i + chunkSize);
      const { error: removeError } = await supabaseAdmin.storage
        .from(BUCKET)
        .remove(chunk);
      if (removeError) {
        throw new Error(`Storage remove failed: ${removeError.message}`);
      }
    }
  }

  return pathsToDelete.length;
}

async function deleteFirestoreDoc(
  docPath: string,
  firebaseToken: string,
): Promise<void> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${firebaseToken}` },
  });
  if (res.status === 404) return;
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Firestore DELETE ${docPath} failed (${res.status}): ${text}`);
  }
}

async function deleteFirestoreMeals(
  uid: string,
  firebaseToken: string,
): Promise<number> {
  const documentsRoot = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/(default)/documents`;
  const baseUrl = `${documentsRoot}/users/${encodeURIComponent(uid)}/meals`;
  const commitUrl = `${documentsRoot}:commit`;
  let deletedCount = 0;

  while (true) {
    const listRes = await fetch(`${baseUrl}?pageSize=100`, {
      headers: { Authorization: `Bearer ${firebaseToken}` },
    });
    if (listRes.status === 404) break;
    if (!listRes.ok) {
      const text = await listRes.text();
      throw new Error(`Firestore list meals failed (${listRes.status}): ${text}`);
    }
    const data = (await listRes.json()) as { documents?: Array<{ name: string }> };
    const docs = data.documents ?? [];
    if (docs.length === 0) break;

    const commitRes = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${firebaseToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: docs.map((doc) => ({ delete: doc.name })),
      }),
    });
    if (!commitRes.ok) {
      const text = await commitRes.text();
      throw new Error(`Firestore batch delete meals failed (${commitRes.status}): ${text}`);
    }
    deletedCount += docs.length;
    if (docs.length < 100) break;
  }

  return deletedCount;
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req.headers.get('Origin'), ALLOWED_ORIGINS);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse(corsHeaders, { error: 'Method not allowed' }, 405);
  }
  if (!FIREBASE_PROJECT_ID) {
    return jsonResponse(corsHeaders, { error: 'Konfigurasi FIREBASE_PROJECT_ID belum disetel pada server.' }, 500);
  }
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(corsHeaders, { error: 'Konfigurasi server penyimpanan tidak tersedia.' }, 500);
  }

  try {
    // 1. Reject oversized payloads & verify Firebase RS256 JWT BEFORE parsing JSON body
    const contentLengthHeader = req.headers.get('content-length');
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
        return jsonResponse(corsHeaders, { error: 'Ukuran payload melebihi batas maksimum.' }, 413);
      }
    }

    const jwtResult = await verifyMobileFirebaseJwt(req, {
      firebaseProjectId: FIREBASE_PROJECT_ID,
      maxSessionAgeSeconds: null,
    });
    if (!jwtResult.ok) {
      return jsonResponse(corsHeaders, { error: jwtResult.error }, jwtResult.status);
    }

    // 2. Parse & strictly validate request body
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return jsonResponse(corsHeaders, { error: 'Payload JSON tidak valid.' }, 400);
    }

    const parsed = requestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(corsHeaders, { error: 'Permintaan tidak valid atau melanggar skema input.' }, 400);
    }
    const input = parsed.data;

    // 3. Enforce recent-login window ONLY for destructive account deletion actions
    const isDeletion =
      input.action === 'delete-account-storage' || input.action === 'delete-account';
    if (isDeletion) {
      const nowSeconds = Math.floor(Date.now() / 1000);
      const maxAge =
        input.action === 'delete-account'
          ? DELETE_ACCOUNT_RECENT_AUTH_SECONDS
          : RECENT_AUTH_MAX_AGE_SECONDS;
      if (nowSeconds - jwtResult.claims.authTimeSeconds > maxAge) {
        return jsonResponse(
          corsHeaders,
          { error: 'Konfirmasi login ulang diperlukan untuk tindakan sensitif ini.' },
          401,
        );
      }
    }

    // 4. Authoritative Firestore account status check (always fail-closed on lookup errors)
    const statusResult = await verifyMobileAccountStatus({
      firebaseProjectId: FIREBASE_PROJECT_ID,
      uid: jwtResult.claims.uid,
      firebaseToken: jwtResult.firebaseToken,
      allowMissingUserDoc: isDeletion,
    });
    if (!statusResult.ok) {
      return jsonResponse(corsHeaders, { error: statusResult.error }, statusResult.status);
    }

    const uid = jwtResult.claims.uid;
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (input.action === 'upload-profile-photo') {
      const bytes = decodeBase64Strict(input.base64Data);
      if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse(corsHeaders, { error: 'Ukuran gambar tidak valid atau melebihi 5 MB.' }, 400);
      }

      const detectedMime = detectImageMagicBytes(bytes);
      if (!detectedMime || !ALLOWED_MEDIA_MIMES.includes(detectedMime)) {
        return jsonResponse(corsHeaders, { error: 'Format gambar tidak didukung. Gunakan JPEG, PNG, atau WebP.' }, 400);
      }

      const ext = detectedMime === 'image/png' ? 'png' : (detectedMime === 'image/webp' ? 'webp' : 'jpg');
      const objectPath = `${uid}/profile/profile_${Date.now()}.${ext}`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from(BUCKET)
        .upload(objectPath, bytes, {
          contentType: detectedMime,
          upsert: true,
        });
      if (uploadError) {
        console.error('[user-account-service] upload-profile-photo failed:', uploadError.message);
        return jsonResponse(corsHeaders, { error: 'Gagal menyimpan foto profil ke server.' }, 500);
      }

      const { data: signedData, error: signError } = await supabaseAdmin.storage
        .from(BUCKET)
        .createSignedUrl(objectPath, 3600);
      if (signError || !signedData?.signedUrl) {
        await supabaseAdmin.storage.from(BUCKET).remove([objectPath]).catch(() => {});
        console.error('[user-account-service] createSignedUrl failed:', signError?.message);
        return jsonResponse(corsHeaders, { error: 'Foto berhasil diunggah tetapi gagal membuat tautan akses.' }, 500);
      }

      return jsonResponse(corsHeaders, {
        path: objectPath,
        signedUrl: signedData.signedUrl,
      });
    }

    if (input.action === 'sign-profile-photo') {
      const storagePath = input.storagePath.replace(/^\/+/, '');
      if (!isSafeProfilePhotoPath(storagePath, uid)) {
        return jsonResponse(corsHeaders, { error: 'Akses ditolak: path foto profil bukan milik Anda.' }, 403);
      }

      const expiresIn = input.expiresInSeconds ?? 3600;
      const { data, error } = await supabaseAdmin.storage
        .from(BUCKET)
        .createSignedUrl(storagePath, expiresIn);
      if (error || !data?.signedUrl) {
        return jsonResponse(corsHeaders, { error: 'Gagal membuat tautan foto profil.' }, 500);
      }

      return jsonResponse(corsHeaders, { signedUrl: data.signedUrl });
    }

    if (input.action === 'delete-profile-photo') {
      const storagePath = input.storagePath.replace(/^\/+/, '');
      if (!isSafeProfilePhotoPath(storagePath, uid)) {
        return jsonResponse(corsHeaders, { error: 'Akses ditolak: path foto profil bukan milik Anda.' }, 403);
      }

      const { error } = await supabaseAdmin.storage
        .from(BUCKET)
        .remove([storagePath]);
      if (error) {
        console.error('[user-account-service] delete-profile-photo failed:', error.message);
        return jsonResponse(corsHeaders, { error: 'Gagal menghapus foto profil lama.' }, 500);
      }

      return jsonResponse(corsHeaders, { deleted: true });
    }

    if (input.action === 'upload-food-image') {
      const bytes = decodeBase64Strict(input.base64Data);
      if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse(corsHeaders, { error: 'Ukuran gambar tidak valid atau melebihi 5 MB.' }, 400);
      }

      const detectedMime = detectImageMagicBytes(bytes);
      if (!detectedMime || !ALLOWED_MEDIA_MIMES.includes(detectedMime)) {
        return jsonResponse(corsHeaders, { error: 'Format gambar tidak didukung. Gunakan JPEG, PNG, atau WebP.' }, 400);
      }

      const ext = detectedMime === 'image/png' ? 'png' : (detectedMime === 'image/webp' ? 'webp' : 'jpg');
      const objectPath = `${uid}/${input.mealId}/food_${Date.now()}.${ext}`;
      if (!isSafeFoodImagePath(objectPath, uid)) {
        return jsonResponse(corsHeaders, { error: 'Path foto makanan tidak valid.' }, 400);
      }

      const { error: uploadError } = await supabaseAdmin.storage
        .from(BUCKET)
        .upload(objectPath, bytes, {
          contentType: detectedMime,
          upsert: true,
        });
      if (uploadError) {
        console.error('[user-account-service] upload-food-image failed:', uploadError.message);
        return jsonResponse(corsHeaders, { error: 'Gagal menyimpan foto makanan ke server.' }, 500);
      }

      return jsonResponse(corsHeaders, {
        path: objectPath,
        mimeType: detectedMime,
        sizeBytes: bytes.byteLength,
      });
    }

    if (input.action === 'sign-food-image') {
      const storagePath = input.storagePath.replace(/^\/+/, '');
      if (!isSafeFoodImagePath(storagePath, uid)) {
        return jsonResponse(corsHeaders, { error: 'Akses ditolak: path foto makanan bukan milik Anda.' }, 403);
      }

      const expiresIn = input.expiresInSeconds ?? 3600;
      const { data, error } = await supabaseAdmin.storage
        .from(BUCKET)
        .createSignedUrl(storagePath, expiresIn);
      if (error || !data?.signedUrl) {
        return jsonResponse(corsHeaders, { error: 'Gagal membuat tautan foto makanan.' }, 500);
      }

      return jsonResponse(corsHeaders, { signedUrl: data.signedUrl });
    }

    if (input.action === 'delete-food-image') {
      const storagePath = input.storagePath.replace(/^\/+/, '');
      if (!isSafeFoodImagePath(storagePath, uid)) {
        return jsonResponse(corsHeaders, { error: 'Akses ditolak: path foto makanan bukan milik Anda.' }, 403);
      }

      const { error } = await supabaseAdmin.storage
        .from(BUCKET)
        .remove([storagePath]);
      if (error) {
        console.error('[user-account-service] delete-food-image failed:', error.message);
        return jsonResponse(corsHeaders, { error: 'Gagal menghapus foto makanan.' }, 500);
      }

      return jsonResponse(corsHeaders, { deleted: true });
    }

    if (input.action === 'delete-account-storage') {
      const deletedCount = await deleteStorageForUid(supabaseAdmin, uid);
      return jsonResponse(corsHeaders, {
        success: true,
        deletedCount,
      });
    }

    if (input.action === 'delete-account') {
      // 1. Pre-flight role check using already-fetched authoritative Firestore actor (no duplicate lookup)
      const actor = statusResult.actor;
      if (actor && (actor.role === 'admin' || actor.role === 'super_admin')) {
        return jsonResponse(
          corsHeaders,
          {
            error: 'Akun administrator hanya dapat dinonaktifkan oleh Super Admin melalui panel CMS.',
          },
          403,
        );
      }

      // 2. Delete Firestore subcollections & user documents FIRST (idempotent batch delete)
      let deletedMeals = 0;
      try {
        deletedMeals = await deleteFirestoreMeals(uid, jwtResult.firebaseToken);
        await deleteFirestoreDoc(`users/${encodeURIComponent(uid)}`, jwtResult.firebaseToken);
        await deleteFirestoreDoc(`profiles/${encodeURIComponent(uid)}`, jwtResult.firebaseToken);
      } catch (fsErr) {
        const msg = fsErr instanceof Error ? fsErr.message : String(fsErr);
        console.error('[user-account-service] Firestore cleanup failed:', msg);
        const isPermission = msg.includes('(403)') || msg.includes('PERMISSION_DENIED');
        return jsonResponse(
          corsHeaders,
          {
            error: isPermission
              ? 'Izin penghapusan data akun di database ditolak.'
              : 'Gagal membersihkan data akun di database. Penghapusan dibatalkan.',
          },
          isPermission ? 403 : 500,
        );
      }

      // 3. Delete all user storage objects (current + legacy users/{uid}/ prefix)
      let deletedStorageObjects = 0;
      try {
        deletedStorageObjects = await deleteStorageForUid(supabaseAdmin, uid);
      } catch (stErr) {
        console.error('[user-account-service] Storage cleanup failed:', stErr instanceof Error ? stErr.message : stErr);
        return jsonResponse(
          corsHeaders,
          { error: 'Gagal membersihkan media penyimpanan akun. Silakan coba lagi.' },
          500,
        );
      }

      // 4. Delete Firebase Auth account if server API key is configured
      let authDeleted = false;
      if (FIREBASE_WEB_API_KEY) {
        const authDelRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: jwtResult.firebaseToken }),
          },
        );
        if (authDelRes.ok) {
          authDeleted = true;
        } else {
          const authErrBody = await authDelRes.text();
          console.error('[user-account-service] Firebase Auth delete failed:', authDelRes.status, authErrBody);
          if (authErrBody.includes('CREDENTIAL_TOO_OLD_LOGIN_REQUIRED')) {
            return jsonResponse(
              corsHeaders,
              { error: 'Konfirmasi login ulang diperlukan untuk menghapus akun.' },
              401,
            );
          }
          return jsonResponse(
            corsHeaders,
            { error: 'Data telah dibersihkan, tetapi gagal menghapus akun autentikasi di server.' },
            502,
          );
        }
      }

      return jsonResponse(corsHeaders, {
        success: true,
        uid,
        deletedMeals,
        deletedStorageObjects,
        authDeleted,
      });
    }

    return jsonResponse(corsHeaders, { error: 'Aksi tidak dikenali.' }, 400);
  } catch (err) {
    console.error('[user-account-service] Unexpected error:', err instanceof Error ? err.message : err);
    return jsonResponse(corsHeaders, { error: 'Terjadi kesalahan internal pada server.' }, 500);
  }
});
