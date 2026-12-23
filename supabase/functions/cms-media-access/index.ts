import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.2';
import { authenticateCmsRequest, fetchFirestoreUserFields } from '../_shared/firebaseAuth.ts';
import {
  ALLOWED_MEDIA_MIMES,
  authorizeMediaAction,
  buildCorsHeaders,
  detectImageMagicBytes,
  isSafeProfilePhotoPath,
  MAX_BASE64_LENGTH,
  MAX_UPLOAD_BYTES,
  parseAllowedOrigins,
  SESSION_MAX_AGE_SECONDS,
} from '../_shared/securityCore.ts';

const FIREBASE_PROJECT_ID = (Deno.env.get('FIREBASE_PROJECT_ID') ?? '').trim();
const FIREBASE_PROJECT_NUMBER = (Deno.env.get('FIREBASE_PROJECT_NUMBER') ?? '').trim();
const ENFORCE_APP_CHECK = (Deno.env.get('ENFORCE_APP_CHECK') || '').toLowerCase() === 'true';
const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
const ALLOWED_ORIGINS = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));

const uidSchema = z.string().trim().regex(/^[a-zA-Z0-9_-]{4,128}$/, 'UID tidak valid.');
const bucketSchema = z.enum(['food-history-images', 'cms-public-media']);

const mediaRequestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('sign-profile-photo'),
    targetUserId: uidSchema,
    storagePath: z.string().trim().min(1).max(500),
    expiresInSeconds: z.number().int().min(30).max(300).optional(),
  }).strict(),
  z.object({
    action: z.literal('sign-profile-photos-batch'),
    items: z.array(
      z.object({
        targetUserId: uidSchema,
        storagePath: z.string().trim().min(1).max(500),
      }).strict(),
    ).min(1).max(30),
    expiresInSeconds: z.number().int().min(30).max(300).optional(),
  }).strict(),
  z.object({
    action: z.literal('sign-media'),
    storagePath: z.string().trim().min(1).max(500),
    expiresInSeconds: z.number().int().min(60).max(7200).optional(),
  }).strict(),
  z.object({
    action: z.literal('sign-media-batch'),
    storagePaths: z.array(z.string().trim().min(1).max(500)).min(1).max(100),
    expiresInSeconds: z.number().int().min(60).max(7200).optional(),
  }).strict(),
  z.object({
    action: z.literal('upload-media'),
    bucket: bucketSchema.default('food-history-images'),
    storagePath: z.string().trim().min(1).max(500),
    mimeType: z.enum(ALLOWED_MEDIA_MIMES),
    base64Data: z.string().min(16).max(MAX_BASE64_LENGTH),
  }).strict(),
  z.object({
    action: z.literal('delete-media'),
    bucket: bucketSchema.default('food-history-images'),
    storagePath: z.string().trim().min(1).max(500),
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
    // 1. Cryptographically verify Firebase ID Token (RS256, iss, aud, exp, auth_time<=8h, email_verified, MFA)
    //    + authoritative Firestore actor status & role lookup
    const authResult = await authenticateCmsRequest(req, {
      firebaseProjectId: FIREBASE_PROJECT_ID,
      maxSessionAgeSeconds: SESSION_MAX_AGE_SECONDS,
      enforceAppCheck: ENFORCE_APP_CHECK,
      firebaseProjectNumber: FIREBASE_PROJECT_NUMBER,
    });
    if (!authResult.ok) {
      return jsonResponse(corsHeaders, { error: authResult.error }, authResult.status);
    }
    const { claims, actor } = authResult.auth;

    // 2. Parse & validate request body strictly with Zod (ignores/rejects client-injected role fields)
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return jsonResponse(corsHeaders, { error: 'Payload JSON tidak valid.' }, 400);
    }
    const parsed = mediaRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(corsHeaders, { error: 'Permintaan tidak valid atau melanggar skema input.' }, 400);
    }
    const input = parsed.data;

    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (input.action === 'sign-profile-photo') {
      const authz = authorizeMediaAction(actor, claims.uid, 'sign-profile-photo');
      if (!authz.allowed) {
        return jsonResponse(corsHeaders, { error: authz.error ?? 'Akses ditolak.' }, authz.status);
      }
      const storagePath = input.storagePath.replace(/^\/+/, '');
      const expiresIn = input.expiresInSeconds ?? 120;
      if (!isSafeProfilePhotoPath(storagePath, input.targetUserId)) {
        return jsonResponse(corsHeaders, { error: 'Path foto profil tidak valid.' }, 400);
      }

      const targetFields = await fetchFirestoreUserFields(
        FIREBASE_PROJECT_ID,
        input.targetUserId,
        authResult.auth.firebaseToken,
      );
      const authoritativePath =
        typeof targetFields?.photo_path?.stringValue === 'string'
          ? targetFields.photo_path.stringValue.trim().replace(/^\/+/, '')
          : '';
      if (!authoritativePath || authoritativePath !== storagePath) {
        return jsonResponse(corsHeaders, { error: 'Path foto profil tidak cocok dengan data pengguna.' }, 403);
      }

      const { data, error } = await supabaseAdmin.storage
        .from('food-history-images')
        .createSignedUrl(storagePath, expiresIn);
      if (error || !data?.signedUrl) {
        console.error('[cms-media-access] sign-profile-photo failed:', error?.message);
        return jsonResponse(corsHeaders, { error: 'Gagal membuat tautan foto profil.' }, 500);
      }
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
      return jsonResponse(corsHeaders, { signedUrl: data.signedUrl, expiresAt });
    }

    if (input.action === 'sign-profile-photos-batch') {
      const authz = authorizeMediaAction(actor, claims.uid, 'sign-profile-photos-batch');
      if (!authz.allowed) {
        return jsonResponse(corsHeaders, { error: authz.error ?? 'Akses ditolak.' }, authz.status);
      }
      const expiresIn = input.expiresInSeconds ?? 120;
      const results: Record<string, { signedUrl: string; expiresAt: string }> = {};
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

      const verifiedEntries: Array<{ targetUserId: string; storagePath: string }> = [];
      await Promise.all(
        input.items.map(async (item) => {
          const storagePath = item.storagePath.replace(/^\/+/, '');
          if (!isSafeProfilePhotoPath(storagePath, item.targetUserId)) return;
          try {
            const targetFields = await fetchFirestoreUserFields(
              FIREBASE_PROJECT_ID,
              item.targetUserId,
              authResult.auth.firebaseToken,
            );
            const authoritativePath =
              typeof targetFields?.photo_path?.stringValue === 'string'
                ? targetFields.photo_path.stringValue.trim().replace(/^\/+/, '')
                : '';
            if (authoritativePath && authoritativePath === storagePath) {
              verifiedEntries.push({ targetUserId: item.targetUserId, storagePath });
            }
          } catch {
            // Skip entries whose authoritative ownership cannot be verified.
          }
        }),
      );

      if (verifiedEntries.length > 0) {
        const paths = verifiedEntries.map((entry) => entry.storagePath);
        const { data: batchData, error: batchError } = await supabaseAdmin.storage
          .from('food-history-images')
          .createSignedUrls(paths, expiresIn);
        if (!batchError && Array.isArray(batchData)) {
          const pathToUid = new Map(verifiedEntries.map((e) => [e.storagePath, e.targetUserId]));
          for (const row of batchData) {
            if (row?.path && row?.signedUrl) {
              const uid = pathToUid.get(row.path);
              if (uid) {
                results[uid] = { signedUrl: row.signedUrl, expiresAt };
              }
            }
          }
        }
      }
      return jsonResponse(corsHeaders, { urls: results });
    }

    if (input.action === 'sign-media') {
      const authz = authorizeMediaAction(actor, claims.uid, 'sign-media', {
        storagePath: input.storagePath,
        bucket: 'food-history-images',
      });
      if (!authz.allowed) {
        return jsonResponse(corsHeaders, { error: authz.error ?? 'Akses ditolak.' }, authz.status);
      }
      const expiresIn = input.expiresInSeconds ?? 3600;
      const { data, error } = await supabaseAdmin.storage
        .from('food-history-images')
        .createSignedUrl(input.storagePath, expiresIn);
      if (error || !data?.signedUrl) {
        console.error('[cms-media-access] sign-media failed:', error?.message);
        return jsonResponse(corsHeaders, { error: 'Gagal membuat tautan akses media.' }, 500);
      }
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
      return jsonResponse(corsHeaders, { signedUrl: data.signedUrl, expiresAt });
    }

    if (input.action === 'sign-media-batch') {
      const expiresIn = input.expiresInSeconds ?? 3600;
      const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
      const validPaths: string[] = [];
      for (const rawPath of input.storagePaths) {
        const authz = authorizeMediaAction(actor, claims.uid, 'sign-media', {
          storagePath: rawPath,
          bucket: 'food-history-images',
        });
        if (authz.allowed && !validPaths.includes(rawPath)) {
          validPaths.push(rawPath);
        }
      }
      const results: Record<string, { signedUrl: string; expiresAt: string }> = {};
      if (validPaths.length > 0) {
        const { data: batchData, error: batchError } = await supabaseAdmin.storage
          .from('food-history-images')
          .createSignedUrls(validPaths, expiresIn);
        if (batchError) {
          console.error('[cms-media-access] sign-media-batch failed:', batchError.message);
          return jsonResponse(corsHeaders, { error: 'Gagal membuat tautan akses media secara batch.' }, 500);
        }
        if (Array.isArray(batchData)) {
          for (const row of batchData) {
            if (row?.path && row?.signedUrl) {
              results[row.path] = { signedUrl: row.signedUrl, expiresAt };
            }
          }
        }
      }
      return jsonResponse(corsHeaders, { urls: results });
    }

    if (input.action === 'upload-media') {
      const authz = authorizeMediaAction(actor, claims.uid, 'upload-media', {
        storagePath: input.storagePath,
        bucket: input.bucket,
      });
      if (!authz.allowed) {
        return jsonResponse(corsHeaders, { error: authz.error ?? 'Akses ditolak.' }, authz.status);
      }

      const bytes = decodeBase64Strict(input.base64Data);
      if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse(corsHeaders, { error: 'Payload file tidak valid atau melebihi batas 5 MB.' }, 400);
      }

      // Server-side magic bytes verification (prevents MIME/extension spoofing)
      const detectedMime = detectImageMagicBytes(bytes);
      if (!detectedMime || detectedMime !== input.mimeType) {
        return jsonResponse(
          corsHeaders,
          { error: 'Signature biner gambar tidak valid atau tidak sesuai dengan MIME type.' },
          400,
        );
      }

      const { error: uploadErr } = await supabaseAdmin.storage
        .from(input.bucket)
        .upload(input.storagePath, bytes, { contentType: detectedMime, upsert: false });
      if (uploadErr) {
        console.error('[cms-media-access] upload-media failed:', uploadErr.message);
        return jsonResponse(corsHeaders, { error: 'Gagal mengunggah file media ke penyimpanan.' }, 500);
      }

      if (input.bucket === 'cms-public-media') {
        const { data } = supabaseAdmin.storage.from('cms-public-media').getPublicUrl(input.storagePath);
        return jsonResponse(corsHeaders, { storagePath: input.storagePath, publicUrl: data.publicUrl });
      }
      const { data: signed, error: signErr } = await supabaseAdmin.storage
        .from('food-history-images')
        .createSignedUrl(input.storagePath, 3600);
      if (signErr || !signed?.signedUrl) {
        console.error('[cms-media-access] post-upload sign failed:', signErr?.message);
        return jsonResponse(corsHeaders, { error: 'File terunggah, namun gagal membuat tautan sementara.' }, 500);
      }
      return jsonResponse(corsHeaders, {
        storagePath: input.storagePath,
        signedUrl: signed.signedUrl,
        expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      });
    }

    if (input.action === 'delete-media') {
      const authz = authorizeMediaAction(actor, claims.uid, 'delete-media', {
        storagePath: input.storagePath,
        bucket: input.bucket,
      });
      if (!authz.allowed) {
        return jsonResponse(corsHeaders, { error: authz.error ?? 'Akses ditolak.' }, authz.status);
      }
      const { error } = await supabaseAdmin.storage.from(input.bucket).remove([input.storagePath]);
      if (error) {
        console.error('[cms-media-access] delete-media failed:', error.message);
        return jsonResponse(corsHeaders, { error: 'Gagal menghapus file media.' }, 500);
      }
      return jsonResponse(corsHeaders, { deleted: true, storagePath: input.storagePath });
    }

    return jsonResponse(corsHeaders, { error: 'Aksi tidak dikenali.' }, 400);
  } catch (err) {
    console.error('[cms-media-access] unexpected error:', err);
    return jsonResponse(corsHeaders, { error: 'Terjadi kesalahan internal saat memproses media.' }, 500);
  }
});
