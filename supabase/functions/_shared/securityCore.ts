/**
 * Pure, runtime-agnostic security policy & validation primitives shared by
 * Supabase Edge Functions (`cms-media-access`, `sync-cms-staff`) and automated
 * Vitest security test suites.
 *
 * No Deno-specific globals or remote URL imports so every security invariant can
 * be unit-tested directly against the exact production logic.
 */

export type CmsRole = 'super_admin' | 'admin' | 'content_editor' | 'staff' | 'user';

export interface VerifiedFirebaseClaims {
  uid: string;
  email?: string;
  emailVerified: boolean;
  authTimeSeconds: number;
  expSeconds: number;
  signInSecondFactor: string | null;
}

export interface FirestoreActorRecord {
  role: CmsRole;
  status: string;
  isActive: boolean;
  mfaEnforced: boolean;
  permissions: string[];
}

export interface PolicyDecision {
  allowed: boolean;
  status: number;
  error?: string;
}

export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60; // 8 jam
export const RECENT_AUTH_MAX_AGE_SECONDS = 5 * 60; // 5 menit
export const MAX_BEARER_TOKEN_LENGTH = 8192;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_BASE64_LENGTH = Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 64;

export const ALLOWED_MEDIA_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedMediaMime = (typeof ALLOWED_MEDIA_MIMES)[number];

export const DEFAULT_ALLOWED_ORIGINS = [
  'https://oopsieeats-web-cms.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
] as const;

const VALID_ROLES = new Set<CmsRole>(['super_admin', 'admin', 'content_editor', 'staff', 'user']);
const MEDIA_CAPABLE_ROLES = new Set<CmsRole>(['super_admin', 'admin', 'content_editor']);
const UID_PATTERN = /^[a-zA-Z0-9_-]{4,128}$/;

export function parseAllowedOrigins(rawEnv?: string | null): string[] {
  if (!rawEnv || !rawEnv.trim()) {
    return [...DEFAULT_ALLOWED_ORIGINS];
  }
  const parsed = rawEnv
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => /^https?:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(origin));
  return parsed.length > 0 ? parsed : [...DEFAULT_ALLOWED_ORIGINS];
}

export function buildCorsHeaders(
  requestOrigin: string | null | undefined,
  allowedOrigins: readonly string[],
): Record<string, string> {
  const normalized = (requestOrigin ?? '').trim().replace(/\/+$/, '');
  const matchedOrigin = normalized && allowedOrigins.includes(normalized)
    ? normalized
    : allowedOrigins[0] ?? 'https://oopsieeats-web-cms.vercel.app';

  return {
    'Access-Control-Allow-Origin': matchedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-firebase-appcheck',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

export function extractBearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token || token.length > MAX_BEARER_TOKEN_LENGTH) return null;
  // Minimal structural sanity check (3 dot-separated JWT segments)
  if (token.split('.').length !== 3) return null;
  return token;
}

export function validateFirebaseTokenClaims(
  payload: Record<string, unknown>,
  options: {
    nowSeconds?: number;
    maxSessionAgeSeconds?: number | null;
    requireEmailVerified?: boolean;
  } = {},
): { ok: true; claims: VerifiedFirebaseClaims } | { ok: false; status: number; error: string } {
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxSessionAgeSeconds =
    options.maxSessionAgeSeconds === undefined
      ? SESSION_MAX_AGE_SECONDS
      : options.maxSessionAgeSeconds;
  const requireEmailVerified = options.requireEmailVerified ?? true;

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!UID_PATTERN.test(sub)) {
    return { ok: false, status: 401, error: 'Token Firebase tidak memiliki klaim sub yang valid.' };
  }
  if (typeof payload.user_id === 'string' && payload.user_id.trim() !== sub) {
    return { ok: false, status: 401, error: 'Klaim identitas token Firebase tidak konsisten.' };
  }

  const exp = typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : 0;
  if (exp <= nowSeconds) {
    return { ok: false, status: 401, error: 'Token Firebase telah kedaluwarsa.' };
  }

  const iat = typeof payload.iat === 'number' && Number.isFinite(payload.iat) ? payload.iat : 0;
  if (iat <= 0 || iat > nowSeconds + 60) {
    return { ok: false, status: 401, error: 'Klaim waktu penerbitan token Firebase tidak valid.' };
  }

  const authTime = typeof payload.auth_time === 'number' && Number.isFinite(payload.auth_time)
    ? payload.auth_time
    : 0;
  if (authTime <= 0 || authTime > nowSeconds + 60) {
    return { ok: false, status: 401, error: 'Klaim auth_time token Firebase tidak valid.' };
  }
  if (maxSessionAgeSeconds !== null && nowSeconds - authTime > maxSessionAgeSeconds) {
    return {
      ok: false,
      status: 401,
      error:
        maxSessionAgeSeconds <= RECENT_AUTH_MAX_AGE_SECONDS
          ? 'Konfirmasi login ulang diperlukan untuk tindakan sensitif ini.'
          : 'Sesi autentikasi telah melampaui batas waktu maksimal 8 jam. Silakan masuk kembali.',
    };
  }

  const emailVerified = payload.email_verified === true;
  if (requireEmailVerified && !emailVerified) {
    return { ok: false, status: 403, error: 'Email akun staf wajib terverifikasi terlebih dahulu.' };
  }

  const firebaseBlock = payload.firebase as Record<string, unknown> | undefined;
  const secondFactor =
    typeof firebaseBlock?.sign_in_second_factor === 'string' &&
    firebaseBlock.sign_in_second_factor.trim().length > 0
      ? firebaseBlock.sign_in_second_factor.trim()
      : null;

  return {
    ok: true,
    claims: {
      uid: sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified,
      authTimeSeconds: authTime,
      expSeconds: exp,
      signInSecondFactor: secondFactor,
    },
  };
}

export function decodeFirestoreActor(
  fields: Record<string, Record<string, unknown>> | undefined,
): FirestoreActorRecord | null {
  if (!fields || typeof fields !== 'object') return null;

  const rawRole = typeof fields.role?.stringValue === 'string' ? fields.role.stringValue.trim() : '';
  const role: CmsRole = VALID_ROLES.has(rawRole as CmsRole) ? (rawRole as CmsRole) : 'user';

  // Fail-closed: missing status or missing is_active is NEVER treated as active!
  const status = typeof fields.status?.stringValue === 'string' ? fields.status.stringValue.trim() : '';
  const isActive = fields.is_active?.booleanValue === true;
  const mfaEnforced = fields.mfa_enforced?.booleanValue === true;

  const rawPerms = (
    fields.permissions?.arrayValue as { values?: Array<Record<string, unknown>> } | undefined
  )?.values;
  const permissions = Array.isArray(rawPerms)
    ? rawPerms
        .map((entry) => (typeof entry?.stringValue === 'string' ? entry.stringValue.trim() : ''))
        .filter((v) => v.length > 0)
    : [];

  return { role, status, isActive, mfaEnforced, permissions };
}

export function evaluateActorMfaAndStatus(
  actor: FirestoreActorRecord | null,
  claims: VerifiedFirebaseClaims,
): PolicyDecision {
  if (!actor || actor.status !== 'active' || actor.isActive !== true) {
    return { allowed: false, status: 403, error: 'Akun staf tidak aktif atau tidak ditemukan.' };
  }
  if (actor.mfaEnforced && !claims.signInSecondFactor) {
    return {
      allowed: false,
      status: 403,
      error: 'Autentikasi dua faktor (MFA) wajib aktif pada sesi akun administrator ini.',
    };
  }
  return { allowed: true, status: 200 };
}

export function isValidUid(uid: string): boolean {
  return UID_PATTERN.test(uid);
}

export function isSafeProfilePhotoPath(storagePath: string, targetUserId: string): boolean {
  if (!storagePath || !isValidUid(targetUserId) || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  const normalized = storagePath.replace(/^\/+/, '');
  if (normalized.length > 500) return false;
  if (normalized.startsWith('cms-media/') || normalized.startsWith('cms-public-media/')) {
    return false;
  }
  const isProfileScoped =
    normalized.startsWith(`${targetUserId}/profile/`) ||
    normalized.startsWith(`users/${targetUserId}/profile/`);
  return isProfileScoped && /^[a-zA-Z0-9._/-]+$/.test(normalized);
}

export function isSafeFoodImagePath(storagePath: string, targetUserId: string): boolean {
  if (!storagePath || !isValidUid(targetUserId) || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  const normalized = storagePath.replace(/^\/+/, '');
  if (normalized.length > 500) return false;
  if (normalized.startsWith('cms-media/') || normalized.startsWith('cms-public-media/')) {
    return false;
  }
  const escapedUid = targetUserId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escapedUid}/[0-9]+/food_[0-9]+\\.(jpg|jpeg|png|webp)$`).test(normalized);
}

export function isSafeCmsStoragePath(
  storagePath: string,
  options: {
    expectedOwnerUid?: string;
    bucket?: 'food-history-images' | 'cms-public-media';
  } = {},
): boolean {
  if (!storagePath || storagePath.length > 500 || storagePath.includes('..') || storagePath.includes('\\')) {
    return false;
  }
  const match = storagePath.match(/^(cms-media|cms-public-media)\/([a-zA-Z0-9_-]{4,128})\/([a-zA-Z0-9._-]{1,200})$/);
  if (!match) return false;
  const [, prefix, ownerUid] = match;
  if (options.bucket === 'cms-public-media' && prefix !== 'cms-public-media') {
    return false;
  }
  if (options.bucket === 'food-history-images' && prefix !== 'cms-media') {
    return false;
  }
  if (options.expectedOwnerUid && ownerUid !== options.expectedOwnerUid) {
    return false;
  }
  return true;
}

export function detectImageMagicBytes(bytes: Uint8Array): AllowedMediaMime | null {
  if (bytes.byteLength < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function authorizeMediaAction(
  actor: FirestoreActorRecord,
  actorUid: string,
  action: 'sign-profile-photo' | 'sign-profile-photos-batch' | 'sign-media' | 'upload-media' | 'delete-media',
  context?: {
    storagePath?: string;
    bucket?: 'food-history-images' | 'cms-public-media';
  },
): PolicyDecision {
  if (action === 'sign-profile-photo' || action === 'sign-profile-photos-batch') {
    const canReadProfilePhotos =
      actor.role === 'super_admin' ||
      (actor.role === 'admin' && actor.permissions.includes('users:profile_photo.read'));
    return canReadProfilePhotos
      ? { allowed: true, status: 200 }
      : { allowed: false, status: 403, error: 'Izin users:profile_photo.read diperlukan.' };
  }

  // Strictly block consumer (`user`) and food-only `staff` from ALL CMS media endpoints
  if (!MEDIA_CAPABLE_ROLES.has(actor.role)) {
    return {
      allowed: false,
      status: 403,
      error: 'Akses ditolak: peran Anda tidak memiliki izin operasi pustaka media CMS.',
    };
  }

  if (action === 'sign-media') {
    if (!context?.storagePath || !isSafeCmsStoragePath(context.storagePath, { bucket: 'food-history-images' })) {
      return { allowed: false, status: 400, error: 'Path media tidak aman.' };
    }
    return { allowed: true, status: 200 };
  }

  if (action === 'upload-media') {
    if (
      !context?.storagePath ||
      !isSafeCmsStoragePath(context.storagePath, {
        expectedOwnerUid: actorUid,
        bucket: context.bucket,
      })
    ) {
      return { allowed: false, status: 400, error: 'Path penyimpanan media tidak valid atau melanggar isolasi bucket/pemilik.' };
    }
    return { allowed: true, status: 200 };
  }

  if (action === 'delete-media') {
    if (
      !context?.storagePath ||
      !isSafeCmsStoragePath(context.storagePath, {
        expectedOwnerUid: actor.role === 'super_admin' ? undefined : actorUid,
        bucket: context.bucket,
      })
    ) {
      return { allowed: false, status: 403, error: 'Akses ditolak: Anda tidak berhak menghapus aset media ini.' };
    }
    return { allowed: true, status: 200 };
  }

  return { allowed: false, status: 400, error: 'Aksi media tidak dikenali.' };
}

export function authorizeSyncStaffActor(actor: FirestoreActorRecord): PolicyDecision {
  if (actor.role !== 'super_admin' || actor.status !== 'active' || actor.isActive !== true) {
    return {
      allowed: false,
      status: 403,
      error: 'Hanya super_admin aktif yang dapat menyinkronkan izin staf.',
    };
  }
  return { allowed: true, status: 200 };
}

export function computeSyncedStaffPermissions(
  targetRole: CmsRole,
  rawPermissions: readonly string[],
): string[] {
  if (targetRole === 'content_editor') {
    return rawPermissions.filter((p) => p === 'articles:publish');
  }
  if (targetRole === 'admin') {
    return rawPermissions.filter((p) => p === 'users:profile_photo.read');
  }
  return [];
}
