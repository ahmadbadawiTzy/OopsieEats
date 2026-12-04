import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getFirebaseAuth } from './firebase';

// No production fallback: unset values stay empty so a misconfigured
// deployment fails closed instead of silently talking to production storage.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured =
  SUPABASE_URL.trim() !== '' && SUPABASE_ANON_KEY.trim() !== '';
export const SUPABASE_MEDIA_BUCKET = 'food-history-images';
export const SUPABASE_PUBLIC_MEDIA_BUCKET = 'cms-public-media';
export const SIGNED_URL_TTL_SECONDS = 3600; // 1 jam

export const ALLOWED_MEDIA_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_MEDIA_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface MediaFileValidationResult {
  isValid: boolean;
  errorMessage?: string;
}

export function validateMediaUploadFile(file: {
  name: string;
  type: string;
  size: number;
}): MediaFileValidationResult {
  if (!ALLOWED_MEDIA_MIMES.includes(file.type as (typeof ALLOWED_MEDIA_MIMES)[number])) {
    return {
      isValid: false,
      errorMessage: 'Format file tidak didukung. Gunakan JPG, PNG, atau WEBP.',
    };
  }
  if (file.size <= 0) {
    return {
      isValid: false,
      errorMessage: 'File kosong tidak dapat diunggah.',
    };
  }
  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    return {
      isValid: false,
      errorMessage: 'Ukuran file melebihi batas maksimum 5 MB.',
    };
  }
  return { isValid: true };
}

export function isSafeCmsStoragePath(storagePath: string, expectedOwnerUid?: string): boolean {
  if (!storagePath || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  const match = storagePath.match(/^(?:cms-media|cms-public-media)\/([a-zA-Z0-9_-]+)\/[a-zA-Z0-9._-]+$/);
  if (!match) {
    return false;
  }
  if (expectedOwnerUid && match[1] !== expectedOwnerUid) {
    return false;
  }
  return true;
}

export function isSignedUrlExpired(expiresAtIso?: string, bufferSeconds = 60): boolean {
  if (!expiresAtIso) return true;
  const expiryMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiryMs)) return true;
  return Date.now() >= expiryMs - bufferSeconds * 1000;
}

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured && import.meta.env.MODE !== 'test') {
    throw new Error(
      'Supabase belum dikonfigurasi: VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY wajib diisi. ' +
        'Tidak ada fallback ke project produksi.',
    );
  }
  if (!supabaseInstance) {
    supabaseInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      accessToken: async () => {
        const auth = getFirebaseAuth();
        return auth.currentUser ? await auth.currentUser.getIdToken() : null;
      },
    });
  }
  return supabaseInstance;
}

export async function uploadPrivateMediaToStorage(
  uid: string,
  fileName: string,
  mimeType: string,
  fileBlob: Blob,
): Promise<{ storagePath: string; signedUrl: string; expiresAt: string }> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '-');
  const storagePath = `cms-media/${uid}/${Date.now()}-${safeName}`;
  if (!isSafeCmsStoragePath(storagePath, uid)) {
    throw new Error('Path penyimpanan media tidak valid atau melanggar isolasi pengguna.');
  }

  const supabase = getSupabaseClient();
  const { error: uploadErr } = await supabase.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .upload(storagePath, fileBlob, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Gagal mengunggah media ke Supabase Storage: ${uploadErr.message}`);
  }

  const { signedUrl, expiresAt } = await createSignedMediaUrl(storagePath);
  return { storagePath, signedUrl, expiresAt };
}

export async function uploadPublicCoverToStorage(
  uid: string,
  fileName: string,
  mimeType: string,
  fileBlob: Blob,
): Promise<{ storagePath: string; publicUrl: string }> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '-');
  const storagePath = `cms-public-media/${uid}/${Date.now()}-${safeName}`;
  if (!isSafeCmsStoragePath(storagePath, uid)) {
    throw new Error('Path penyimpanan cover publik tidak valid.');
  }

  const supabase = getSupabaseClient();
  const { error: uploadErr } = await supabase.storage
    .from(SUPABASE_PUBLIC_MEDIA_BUCKET)
    .upload(storagePath, fileBlob, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(`Gagal mengunggah cover artikel ke bucket publik: ${uploadErr.message}`);
  }

  const { data } = supabase.storage.from(SUPABASE_PUBLIC_MEDIA_BUCKET).getPublicUrl(storagePath);
  return { storagePath, publicUrl: data.publicUrl };
}

export async function createSignedMediaUrl(
  storagePath: string,
  expiresInSeconds = SIGNED_URL_TTL_SECONDS,
): Promise<{ signedUrl: string; expiresAt: string }> {
  if (!isSafeCmsStoragePath(storagePath)) {
    throw new Error('Path media tidak aman untuk pembuatan signed URL.');
  }
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Gagal membuat signed URL dari bucket privat.');
  }
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  return { signedUrl: data.signedUrl, expiresAt };
}

export const PROFILE_PHOTO_SIGNED_TTL_SECONDS = 120; // 2 menit

export function isSafeUserProfilePhotoPath(storagePath: string, targetUserId: string): boolean {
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

export async function createSignedUserProfilePhotoUrl(
  storagePath: string,
  targetUserId: string,
  expiresInSeconds = PROFILE_PHOTO_SIGNED_TTL_SECONDS,
): Promise<{ signedUrl: string; expiresAt: string }> {
  const normalized = storagePath.replace(/^\/+/, '');
  if (!isSafeUserProfilePhotoPath(normalized, targetUserId)) {
    throw new Error('Path foto profil tidak valid atau tidak sesuai kepemilikan akun.');
  }
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(SUPABASE_MEDIA_BUCKET)
    .createSignedUrl(normalized, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'Gagal membuat signed URL foto profil.');
  }
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  return { signedUrl: data.signedUrl, expiresAt };
}

export async function deletePrivateMediaFromStorage(
  storagePath: string,
  ownerUid?: string,
  bucket: 'food-history-images' | 'cms-public-media' = SUPABASE_MEDIA_BUCKET,
): Promise<void> {
  if (!isSafeCmsStoragePath(storagePath, ownerUid)) {
    throw new Error('Akses ditolak: Path media tidak valid atau bukan milik Anda.');
  }
  const supabase = getSupabaseClient();
  const { error } = await supabase.storage.from(bucket).remove([storagePath]);
  if (error) {
    throw new Error(`Gagal menghapus file dari Supabase Storage: ${error.message}`);
  }
}

export async function syncCmsStaffPermissionsToSupabase(targetUid: string): Promise<void> {
  if (!isSupabaseConfigured || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return;
  }
  const user = getFirebaseAuth().currentUser;
  if (!user) {
    throw new Error('Sesi Firebase tidak tersedia untuk sinkronisasi izin Storage.');
  }
  const firebaseToken = await user.getIdToken();
  const baseUrl = SUPABASE_URL.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/functions/v1/sync-cms-staff`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${firebaseToken}`,
    },
    body: JSON.stringify({ targetUid }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errBody.error || `Sinkronisasi izin Storage Supabase gagal (HTTP ${res.status}).`,
    );
  }
}
