import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getAppCheckTokenHeader, getFirebaseAuth } from './firebase';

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

async function callMediaAccessFunction<T>(payload: Record<string, unknown>): Promise<T> {
  if (!isSupabaseConfigured || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
      'Supabase belum dikonfigurasi: VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY wajib diisi.',
    );
  }
  const user = getFirebaseAuth().currentUser;
  if (!user) {
    throw new Error('Sesi Firebase tidak tersedia untuk mengakses penyimpanan media.');
  }
  const firebaseToken = await user.getIdToken();
  const appCheckHeaders =
    typeof getAppCheckTokenHeader === 'function' ? await getAppCheckTokenHeader() : {};
  const baseUrl = SUPABASE_URL.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/functions/v1/cms-media-access`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${firebaseToken}`,
      ...appCheckHeaders,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data?.error || `Operasi media Supabase gagal (HTTP ${res.status}).`);
  }
  return data;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca file media.'));
    reader.readAsDataURL(blob);
  });
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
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
  const base64Data = await blobToBase64(fileBlob);
  return callMediaAccessFunction<{ storagePath: string; signedUrl: string; expiresAt: string }>({
    action: 'upload-media',
    bucket: SUPABASE_MEDIA_BUCKET,
    storagePath,
    mimeType,
    base64Data,
  });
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
  const base64Data = await blobToBase64(fileBlob);
  return callMediaAccessFunction<{ storagePath: string; publicUrl: string }>({
    action: 'upload-media',
    bucket: SUPABASE_PUBLIC_MEDIA_BUCKET,
    storagePath,
    mimeType,
    base64Data,
  });
}

export async function createSignedMediaUrl(
  storagePath: string,
  expiresInSeconds = SIGNED_URL_TTL_SECONDS,
): Promise<{ signedUrl: string; expiresAt: string }> {
  if (!isSafeCmsStoragePath(storagePath)) {
    throw new Error('Path media tidak aman untuk pembuatan signed URL.');
  }
  return callMediaAccessFunction<{ signedUrl: string; expiresAt: string }>({
    action: 'sign-media',
    storagePath,
    expiresInSeconds,
  });
}

export async function createSignedMediaUrlsBatch(
  storagePaths: string[],
  expiresInSeconds = SIGNED_URL_TTL_SECONDS,
): Promise<Record<string, { signedUrl: string; expiresAt: string }>> {
  const validPaths = Array.from(
    new Set(storagePaths.filter((p) => isSafeCmsStoragePath(p))),
  );
  if (validPaths.length === 0) return {};
  const res = await callMediaAccessFunction<{
    urls?: Record<string, { signedUrl: string; expiresAt: string }>;
  }>({
    action: 'sign-media-batch',
    storagePaths: validPaths,
    expiresInSeconds,
  });
  return res.urls ?? {};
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
  return callMediaAccessFunction<{ signedUrl: string; expiresAt: string }>({
    action: 'sign-profile-photo',
    targetUserId,
    storagePath: normalized,
    expiresInSeconds,
  });
}

export async function createSignedUserProfilePhotoUrlsBatch(
  items: Array<{ targetUserId: string; storagePath: string }>,
  expiresInSeconds = PROFILE_PHOTO_SIGNED_TTL_SECONDS,
): Promise<Record<string, { signedUrl: string; expiresAt: string }>> {
  const validItems = items
    .map((item) => ({
      targetUserId: item.targetUserId,
      storagePath: item.storagePath.replace(/^\/+/, ''),
    }))
    .filter((item) => isSafeUserProfilePhotoPath(item.storagePath, item.targetUserId));
  if (validItems.length === 0) return {};
  const res = await callMediaAccessFunction<{
    urls?: Record<string, { signedUrl: string; expiresAt: string }>;
  }>({
    action: 'sign-profile-photos-batch',
    items: validItems,
    expiresInSeconds,
  });
  return res.urls ?? {};
}

export async function deletePrivateMediaFromStorage(
  storagePath: string,
  ownerUid?: string,
  bucket: 'food-history-images' | 'cms-public-media' = SUPABASE_MEDIA_BUCKET,
): Promise<void> {
  if (!isSafeCmsStoragePath(storagePath, ownerUid)) {
    throw new Error('Akses ditolak: Path media tidak valid atau bukan milik Anda.');
  }
  await callMediaAccessFunction<{ deleted: boolean }>({
    action: 'delete-media',
    bucket,
    storagePath,
  });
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
  const appCheckHeaders =
    typeof getAppCheckTokenHeader === 'function' ? await getAppCheckTokenHeader() : {};
  const baseUrl = SUPABASE_URL.replace(/\/+$/, '');
  const res = await fetch(`${baseUrl}/functions/v1/sync-cms-staff`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${firebaseToken}`,
      ...appCheckHeaders,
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
