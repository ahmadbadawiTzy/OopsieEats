import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  writeBatch,
  type DocumentReference,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  browserPopupRedirectResolver,
  deleteUser,
  EmailAuthProvider,
  getAdditionalUserInfo,
  getMultiFactorResolver,
  GoogleAuthProvider,
  multiFactor,
  onAuthStateChanged,
  onIdTokenChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  TotpMultiFactorGenerator,
  updatePassword,
  type MultiFactorError,
  type MultiFactorResolver,
  type TotpSecret,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import { validateAtwater } from '../core/atwater';
import {
  buildSafeAuthActionCodeSettings,
  getFirebaseAuth,
  getFirebaseDb,
  isAppCheckEnabled,
} from '../core/firebase';
import {
  canAccessCms,
  canChangeRoleOrPermissions,
  canManageTargetUser,
  canTransitionArticleStatus,
  hasPermission,
  isProfileCompleteFromDoc,
  normalizeUserRole,
  resolveAccountStatus,
} from '../core/rbac';
import {
  createSignedMediaUrl,
  createSignedMediaUrlsBatch,
  createSignedUserProfilePhotoUrl,
  createSignedUserProfilePhotoUrlsBatch,
  deletePrivateMediaFromStorage,
  isSafeUserProfilePhotoPath,
  isSignedUrlExpired,
  PROFILE_PHOTO_SIGNED_TTL_SECONDS,
  SIGNED_URL_TTL_SECONDS,
  SUPABASE_MEDIA_BUCKET,
  SUPABASE_PUBLIC_MEDIA_BUCKET,
  syncCmsStaffPermissionsToSupabase,
  uploadPrivateMediaToStorage,
  uploadPublicCoverToStorage,
  validateMediaUploadFile,
} from '../core/supabase';
import {
  isSafeHttpsUrl,
  stripUndefined,
  validateImageMagicBytes,
} from '../core/security';
import {
  firstZodErrorMessage,
  loginCredentialsSchema,
  newPasswordSchema,
  passwordResetEmailSchema,
  reauthPasswordSchema,
  suspendUserInputSchema,
  totpOtpSchema,
  updateStaffRoleInputSchema,
  updateSystemConfigPatchSchema,
  upsertAnnouncementInputSchema,
  upsertArticleInputSchema,
  upsertCategoryInputSchema,
  upsertFoodInputSchema,
} from '../core/validation';
import {
  CmsAnnouncementRecord,
  CmsArticleRecord,
  CmsAuditLogRecord,
  CmsCategoryRecord,
  CmsDashboardSummary,
  CmsFoodRecord,
  CmsMediaRecord,
  CmsSessionInfo,
  CmsSystemConfig,
  CmsUserRecord,
  MfaChallengeInfo,
  MfaFactorHint,
  TotpEnrollmentDraft,
} from '../types/models';
import { ArticleStatus, PermissionKey, UserRole } from '../types/rbac';

export class CmsAuthError extends Error {
  public readonly code: string;
  public readonly mfaChallenge?: MfaChallengeInfo;
  constructor(code: string, message: string, options?: { mfaChallenge?: MfaChallengeInfo }) {
    super(message);
    this.name = 'CmsAuthError';
    this.code = code;
    this.mfaChallenge = options?.mfaChallenge;
  }
}

export interface UpsertFoodInput {
  id?: string;
  name: string;
  name_en?: string;
  category: string;
  yolo_class: string;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  serving_size_g?: number;
  source?: string;
  deactivation_reason?: string;
  is_active: boolean;
}

export interface UpsertArticleInput {
  id?: string;
  title: string;
  slug: string;
  category_id: string;
  summary: string;
  content_markdown: string;
  structured_content?: string;
  cover_image_url?: string;
  status: ArticleStatus;
  isAutosave?: boolean;
}

export interface UpsertCategoryInput {
  id?: string;
  name: string;
  slug: string;
  description: string;
}

export interface UpsertAnnouncementInput {
  id?: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'urgent';
  is_active: boolean;
}

export interface UploadMediaInput {
  name: string;
  type: string;
  size: number;
  file?: Blob;
  visibility?: 'private' | 'public';
}

export interface CmsDataService {
  onSessionExpired?(callback: () => void): () => void;
  restoreSession?(): Promise<CmsUserRecord | null>;
  loginStaff(email: string, password: string): Promise<CmsUserRecord>;
  loginWithGoogle?(): Promise<CmsUserRecord>;
  resolveMfaSignIn?(otpCode: string, factorUid?: string): Promise<CmsUserRecord>;
  cancelMfaSignIn?(): void;
  resendVerificationEmail?(email: string, password: string): Promise<void>;
  logoutStaff(): Promise<void>;
  reauthenticateStaff?(password: string): Promise<void>;
  reauthenticateWithGoogle?(): Promise<void>;
  getSessionInfo?(): Promise<CmsSessionInfo>;
  recordUserActivity?(): void;
  validateActiveSession?(): Promise<void>;
  startTotpMfaEnrollment?(): Promise<TotpEnrollmentDraft>;
  finalizeTotpMfaEnrollment?(otpCode: string, displayName?: string): Promise<void>;
  unenrollMfaFactor?(factorUid: string): Promise<void>;
  getCurrentActor(): CmsUserRecord | null;
  setCurrentActor(actor: CmsUserRecord | null): void;
  expireSession(): void;

  getDashboardSummary(actor: CmsUserRecord): Promise<CmsDashboardSummary>;
  listUsers(actor: CmsUserRecord): Promise<CmsUserRecord[]>;
  setUserSuspension(
    actor: CmsUserRecord,
    targetUserId: string,
    suspend: boolean,
    reason: string,
  ): Promise<CmsUserRecord>;
  updateStaffRoleAndPermissions(
    actor: CmsUserRecord,
    targetUserId: string,
    newRole: UserRole,
    permissions: PermissionKey[],
  ): Promise<CmsUserRecord>;
  getUserProfilePhotoUrl(
    actor: CmsUserRecord,
    targetUserId: string,
  ): Promise<{ url: string; expiresAt: string; source: 'signed_storage' | 'verified_url' } | null>;
  getUserProfilePhotoUrlsBatch?(
    actor: CmsUserRecord,
    targets: Array<{ targetUserId: string; storagePath: string }>,
    expiresInSeconds?: number,
  ): Promise<Record<string, { url: string; expiresAt: string }>>;

  listFoods(actor: CmsUserRecord): Promise<CmsFoodRecord[]>;
  upsertFood(actor: CmsUserRecord, input: UpsertFoodInput): Promise<CmsFoodRecord>;
  toggleFoodActive(
    actor: CmsUserRecord,
    foodId: string,
    isActive: boolean,
    reason?: string,
  ): Promise<CmsFoodRecord>;
  bulkUpsertFoods(
    actor: CmsUserRecord,
    items: UpsertFoodInput[],
  ): Promise<{ imported: number; failed: number }>;
  deleteFood(actor: CmsUserRecord, foodId: string): Promise<void>;

  listCategories(actor: CmsUserRecord): Promise<CmsCategoryRecord[]>;
  upsertCategory(actor: CmsUserRecord, input: UpsertCategoryInput): Promise<CmsCategoryRecord>;
  deleteCategory(actor: CmsUserRecord, categoryId: string): Promise<void>;

  listArticles(actor: CmsUserRecord): Promise<CmsArticleRecord[]>;
  upsertArticle(actor: CmsUserRecord, input: UpsertArticleInput): Promise<CmsArticleRecord>;
  transitionArticleStatus(
    actor: CmsUserRecord,
    articleId: string,
    nextStatus: ArticleStatus,
  ): Promise<CmsArticleRecord>;
  deleteArticle(actor: CmsUserRecord, articleId: string): Promise<void>;

  listAnnouncements(actor: CmsUserRecord): Promise<CmsAnnouncementRecord[]>;
  upsertAnnouncement(
    actor: CmsUserRecord,
    input: UpsertAnnouncementInput,
  ): Promise<CmsAnnouncementRecord>;
  toggleAnnouncementActive(
    actor: CmsUserRecord,
    announcementId: string,
    isActive: boolean,
  ): Promise<CmsAnnouncementRecord>;
  deleteAnnouncement(actor: CmsUserRecord, announcementId: string): Promise<void>;

  listMedia(actor: CmsUserRecord, options?: { publicOnly?: boolean }): Promise<CmsMediaRecord[]>;
  uploadMedia(actor: CmsUserRecord, file: UploadMediaInput): Promise<CmsMediaRecord>;
  refreshMediaSignedUrl(actor: CmsUserRecord, mediaId: string): Promise<CmsMediaRecord>;
  deleteMedia(actor: CmsUserRecord, mediaId: string): Promise<void>;

  getSystemConfig(actor: CmsUserRecord): Promise<CmsSystemConfig>;
  updateSystemConfig(
    actor: CmsUserRecord,
    patch: Partial<Pick<CmsSystemConfig, 'maintenance_mode' | 'atwater_max_deviation_percent' | 'global_banner_message'>>,
  ): Promise<CmsSystemConfig>;

  listAuditLogs(actor: CmsUserRecord): Promise<CmsAuditLogRecord[]>;

  changePassword(actor: CmsUserRecord, currentPassword: string, newPassword: string): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
}

function assertStaffSession(actor: CmsUserRecord | null | undefined, sessionExpired = false): asserts actor is CmsUserRecord {
  if (sessionExpired || !actor) {
    throw new CmsAuthError('SESSION_EXPIRED', 'Sesi staf telah berakhir. Silakan masuk kembali.');
  }
  if (actor.status === 'suspended' || actor.status === 'deleted' || !actor.is_active) {
    throw new CmsAuthError(
      'ACCOUNT_SUSPENDED',
      'Akun Anda telah ditangguhkan atau dinonaktifkan. Hubungi Super Admin.',
    );
  }
  if (!canAccessCms(actor)) {
    throw new CmsAuthError(
      'CONSUMER_FORBIDDEN',
      'Akses Ditolak: Akun konsumen (role: user) hanya dapat digunakan pada aplikasi Mobile OopsieEats.',
    );
  }
}

function assertPermission(actor: CmsUserRecord, permission: PermissionKey, message?: string): void {
  assertStaffSession(actor);
  if (!hasPermission(actor, permission)) {
    throw new CmsAuthError(
      'FORBIDDEN_PERMISSION',
      message ?? `Otorisasi ditolak: Anda tidak memiliki izin '${permission}'.`,
    );
  }
}

function assertAnyPermission(
  actor: CmsUserRecord,
  permissions: readonly PermissionKey[],
  message?: string,
): void {
  assertStaffSession(actor);
  if (!permissions.some((perm) => hasPermission(actor, perm))) {
    throw new CmsAuthError(
      'FORBIDDEN_PERMISSION',
      message ?? `Otorisasi ditolak: Anda tidak memiliki salah satu izin yang diperlukan (${permissions.join(', ')}).`,
    );
  }
}

function freezeActor(actor: CmsUserRecord): CmsUserRecord {
  if (Object.isFrozen(actor) && Object.isFrozen(actor.permissions)) {
    return actor;
  }
  const frozenPerms = Object.freeze([...actor.permissions]) as unknown as PermissionKey[];
  return Object.freeze({ ...actor, permissions: frozenPerms });
}

function mapFirestoreUser(id: string, data: Record<string, unknown>): CmsUserRecord {
  const status = resolveAccountStatus(data as Parameters<typeof resolveAccountStatus>[0]);
  return {
    id,
    email: typeof data.email === 'string' ? data.email : '',
    name:
      (typeof data.full_name === 'string' && data.full_name) ||
      (typeof data.name === 'string' && data.name) ||
      'Tanpa Nama',
    role: normalizeUserRole(typeof data.role === 'string' ? data.role : undefined),
    status,
    is_active: status === 'active' || status === 'pending_profile',
    is_profile_complete: isProfileCompleteFromDoc(data as Parameters<typeof isProfileCompleteFromDoc>[0]),
    permissions: Array.isArray(data.permissions) ? (data.permissions as PermissionKey[]) : [],
    photo_url: typeof data.photo_url === 'string' && isSafeHttpsUrl(data.photo_url) ? data.photo_url : undefined,
    photo_path: typeof data.photo_path === 'string' && data.photo_path.trim() ? data.photo_path.trim() : undefined,
    mfa_enforced: data.mfa_enforced === true,
    deactivation_reason: typeof data.deactivation_reason === 'string' ? data.deactivation_reason : undefined,
    created_at: normalizeAuditLogCreatedAt(data.created_at) || '',
    updated_at: normalizeAuditLogCreatedAt(data.updated_at) || undefined,
    updated_by: typeof data.updated_by === 'string' ? data.updated_by : undefined,
  };
}

/**
 * Normalisasi `created_at` dokumen `cms_audit_logs` menjadi ISO-8601 string.
 *
 * Koleksi ini berisi campuran data legacy dan baru:
 * - 12 dokumen legacy menulis `created_at` sebagai STRING (kadang bukan ISO ketat).
 * - `writeAuditLog()` baru menulis `created_at: serverTimestamp()` (Firestore Timestamp).
 *
 * Firestore mengurutkan nilai berdasarkan tipe sebelum nilainya, sehingga
 * hasil query Timestamp dan string digabungkan di klien. Nilai yang tidak bisa
 * diparse tetap dikembalikan apa adanya agar tidak menghilangkan jejak audit.
 */
export function normalizeAuditLogCreatedAt(value: unknown): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '';
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? trimmed : new Date(parsed).toISOString();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }
  if (value && typeof value === 'object') {
    // Firestore Timestamp (SDK web) memiliki toDate(); fallback ke seconds/nanoseconds.
    const timestampLike = value as {
      toDate?: () => Date;
      seconds?: number;
      nanoseconds?: number;
    };
    if (typeof timestampLike.toDate === 'function') {
      try {
        const date = timestampLike.toDate();
        return Number.isNaN(date.getTime()) ? '' : date.toISOString();
      } catch {
        return '';
      }
    }
    if (typeof timestampLike.seconds === 'number' && Number.isFinite(timestampLike.seconds)) {
      const date = new Date(timestampLike.seconds * 1000);
      return Number.isNaN(date.getTime()) ? '' : date.toISOString();
    }
  }
  return '';
}

/**
 * Urutkan log audit terbaru lebih dulu berdasarkan `created_at` (ISO string).
 * Entri dengan timestamp tidak valid diletakkan di akhir agar tidak menyembunyikan
 * log yang valid. Sorting dilakukan di JS karena `created_at` legacy bercampur tipe.
 */
export function sortAuditLogsByCreatedAtDesc<T extends { created_at: string }>(logs: readonly T[]): T[] {
  return [...logs].sort((left, right) => {
    const leftMs = Date.parse(left.created_at);
    const rightMs = Date.parse(right.created_at);
    const leftInvalid = Number.isNaN(leftMs);
    const rightInvalid = Number.isNaN(rightMs);
    if (leftInvalid && rightInvalid) return 0;
    if (leftInvalid) return 1;
    if (rightInvalid) return -1;
    return rightMs - leftMs;
  });
}

export interface CategoryPreservedFields {
  article_count: number;
  created_at: string;
}

/**
 * Tentukan field `cms_categories` yang harus dipertahankan saat update.
 * Dokumen legacy tidak memiliki `updated_at`, dan `article_count` dihitung oleh
 * pipeline lain sehingga TIDAK boleh di-reset ke 0 oleh CMS.
 */
export function resolveCategoryPreservedFields(
  existing: Record<string, unknown> | null | undefined,
  nowIso: string,
): CategoryPreservedFields {
  const rawCount = Number(existing?.article_count);
  const articleCount = Number.isFinite(rawCount) && rawCount >= 0 ? rawCount : 0;
  const existingCreatedAt = normalizeAuditLogCreatedAt(existing?.created_at);
  return {
    article_count: articleCount,
    created_at: existingCreatedAt || nowIso,
  };
}

/**
 * Best-effort hapus objek Supabase Storage yang sudah terunggah ketika penulisan
 * metadata Firestore gagal. Kegagalan cleanup tidak boleh menutupi error asli.
 * Parameter `remove` dapat diinjeksi untuk pengujian tanpa jaringan.
 */
export async function cleanupOrphanedMediaUpload(
  storagePath: string | null | undefined,
  ownerUid: string,
  remove: (
    path: string,
    ownerUid?: string,
    bucket?: typeof SUPABASE_MEDIA_BUCKET | typeof SUPABASE_PUBLIC_MEDIA_BUCKET,
  ) => Promise<void> = deletePrivateMediaFromStorage,
  bucket?: typeof SUPABASE_MEDIA_BUCKET | typeof SUPABASE_PUBLIC_MEDIA_BUCKET,
): Promise<boolean> {
  if (!storagePath || typeof storagePath !== 'string' || !storagePath.trim()) return false;
  try {
    if (bucket) {
      await remove(storagePath, ownerUid, bucket);
    } else {
      await remove(storagePath, ownerUid);
    }
    return true;
  } catch {
    return false;
  }
}

function mapAuditLogDoc(id: string, raw: Record<string, unknown>): CmsAuditLogRecord {
  return {
    ...(raw as Omit<CmsAuditLogRecord, 'id' | 'created_at'>),
    id,
    created_at: normalizeAuditLogCreatedAt(raw.created_at),
  };
}

export function createSeedUsers(): CmsUserRecord[] {
  return [
    {
      id: 'staff-super-1',
      email: 'superadmin@oopsieeats.com',
      name: 'Raka SuperAdmin',
      role: 'super_admin',
      status: 'active',
      is_active: true,
      is_profile_complete: true,
      permissions: [],
      created_at: '2026-01-10T08:00:00.000Z',
    },
    {
      id: 'staff-admin-1',
      email: 'admin@oopsieeats.com',
      name: 'Nadia Operasional Admin',
      role: 'admin',
      status: 'active',
      is_active: true,
      is_profile_complete: true,
      permissions: [],
      created_at: '2026-01-15T08:00:00.000Z',
    },
    {
      id: 'staff-editor-1',
      email: 'editor@oopsieeats.com',
      name: 'Bima Content Editor',
      role: 'content_editor',
      status: 'active',
      is_active: true,
      is_profile_complete: true,
      permissions: [],
      created_at: '2026-02-01T08:00:00.000Z',
    },
    {
      id: 'staff-editor-pub',
      email: 'senior.editor@oopsieeats.com',
      name: 'Sari Senior Editor',
      role: 'content_editor',
      status: 'active',
      is_active: true,
      is_profile_complete: true,
      permissions: ['articles:publish'],
      created_at: '2026-02-05T08:00:00.000Z',
    },
    {
      id: 'staff-suspended-1',
      email: 'suspended.staff@oopsieeats.com',
      name: 'Doni Suspended Staff',
      role: 'admin',
      status: 'suspended',
      is_active: false,
      is_profile_complete: true,
      permissions: [],
      deactivation_reason: 'Audit keamanan internal',
      created_at: '2026-02-10T08:00:00.000Z',
    },
    {
      id: 'user-consumer-1',
      email: 'budi.user@gmail.com',
      name: 'Budi Santoso',
      role: 'user',
      status: 'active',
      is_active: true,
      is_profile_complete: true,
      permissions: [],
      created_at: '2026-03-01T08:00:00.000Z',
    },
    {
      id: 'user-consumer-2',
      email: 'citra.pending@gmail.com',
      name: 'Citra Lestari',
      role: 'user',
      status: 'pending_profile',
      is_active: true,
      is_profile_complete: false,
      permissions: [],
      created_at: '2026-03-10T08:00:00.000Z',
    },
    {
      id: 'user-consumer-3',
      email: 'eko.suspended@gmail.com',
      name: 'Eko Prasetyo',
      role: 'user',
      status: 'suspended',
      is_active: false,
      is_profile_complete: true,
      permissions: [],
      deactivation_reason: 'Spam laporan makanan',
      created_at: '2026-03-12T08:00:00.000Z',
    },
  ];
}

/**
 * In-memory implementation khusus untuk unit test & simulasi lokal tanpa jaringan.
 */
export class InMemoryCmsDataService implements CmsDataService {
  private currentActor: CmsUserRecord | null = null;
  private sessionExpiredFlag = false;

  private users: CmsUserRecord[] = createSeedUsers();
  private foods: CmsFoodRecord[] = [
    {
      id: 'food-nasi-goreng',
      name: 'Nasi Goreng Kampung',
      category: 'Makanan Utama',
      yolo_class: 'nasi_goreng',
      calories_per_100g: 168,
      protein_per_100g: 6.2,
      carbs_per_100g: 23.4,
      fat_per_100g: 5.5,
      is_active: true,
      updated_at: '2026-04-01T10:00:00.000Z',
      updated_by: 'staff-admin-1',
    },
    {
      id: 'food-ayam-bakar',
      name: 'Ayam Bakar Dada',
      category: 'Lauk Protein',
      yolo_class: 'ayam_bakar',
      calories_per_100g: 195,
      protein_per_100g: 26.0,
      carbs_per_100g: 3.5,
      fat_per_100g: 8.5,
      is_active: true,
      updated_at: '2026-04-02T10:00:00.000Z',
      updated_by: 'staff-admin-1',
    },
  ];
  private categories: CmsCategoryRecord[] = [
    {
      id: 'cat-nutrisi-harian',
      name: 'Nutrisi Harian',
      slug: 'nutrisi-harian',
      description: 'Panduan makronutrien dan keseimbangan piring makan.',
      article_count: 2,
      updated_at: '2026-04-01T08:00:00.000Z',
    },
    {
      id: 'cat-manajemen-kalori',
      name: 'Manajemen Kalori',
      slug: 'manajemen-kalori',
      description: 'Strategi defisit dan surplus kalori yang sehat.',
      article_count: 1,
      updated_at: '2026-04-01T08:00:00.000Z',
    },
  ];
  private articles: CmsArticleRecord[] = [
    {
      id: 'art-1',
      title: 'Memahami Rumus Mifflin-St Jeor untuk Target Kalori Harian',
      slug: 'memahami-rumus-mifflin-st-jeor',
      category_id: 'cat-manajemen-kalori',
      category_name: 'Manajemen Kalori',
      summary: 'Cara menghitung BMR dan TDEE secara akurat sesuai tingkat aktivitas.',
      content_markdown: '# Target Kalori Harian\n\nGunakan Mifflin-St Jeor untuk estimasi BMR awal.',
      status: 'published',
      author_id: 'staff-editor-pub',
      author_name: 'Sari Senior Editor',
      updated_at: '2026-04-05T09:00:00.000Z',
      published_at: '2026-04-05T09:00:00.000Z',
    },
    {
      id: 'art-2',
      title: 'Panduan Porsi Protein Seimbang',
      slug: 'panduan-porsi-protein-seimbang',
      category_id: 'cat-nutrisi-harian',
      category_name: 'Nutrisi Harian',
      summary: 'Ringkasan kebutuhan protein harian berdasarkan berat badan.',
      content_markdown: '# Protein Harian\n\nTargetkan 1.2g - 1.6g per kg berat badan.',
      status: 'in_review',
      author_id: 'staff-editor-1',
      author_name: 'Bima Content Editor',
      updated_at: '2026-04-06T09:00:00.000Z',
    },
  ];
  private announcements: CmsAnnouncementRecord[] = [
    {
      id: 'ann-1',
      title: 'Pembaruan Model Deteksi Makanan YOLO26n',
      body: 'Akurasi deteksi 29 hidangan Nusantara ditingkatkan pada versi aplikasi 1.0.1.',
      severity: 'info',
      is_active: true,
      updated_at: '2026-04-07T08:00:00.000Z',
      updated_by: 'staff-admin-1',
    },
  ];
  private media: CmsMediaRecord[] = [
    {
      id: 'media-1',
      file_name: 'panduan-piring-sehat.webp',
      storage_path: 'cms-media/staff-editor-pub/panduan-piring-sehat.webp',
      signed_url: 'https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/sign/food-history-images/cms-media/staff-editor-pub/panduan-piring-sehat.webp?token=sim-token',
      signed_url_expires_at: new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
      mime_type: 'image/webp',
      size_bytes: 245760,
      uploaded_by: 'staff-editor-pub',
      uploaded_by_name: 'Sari Senior Editor',
      created_at: '2026-04-04T08:00:00.000Z',
    },
  ];
  private systemConfig: CmsSystemConfig = {
    id: 'global',
    maintenance_mode: false,
    atwater_max_deviation_percent: 30,
    global_banner_message: 'Operasional sistem normal.',
    updated_at: '2026-04-01T08:00:00.000Z',
    updated_by: 'staff-super-1',
  };
  private auditLogs: CmsAuditLogRecord[] = [
    {
      id: 'log-init-1',
      action: 'SYSTEM_INIT',
      entity_type: 'config',
      entity_id: 'global',
      user_id: 'staff-super-1',
      user_email: 'superadmin@oopsieeats.com',
      performed_by: 'staff-super-1',
      details: 'Inisialisasi konfigurasi RBAC 4-Role & 4-Status.',
      created_at: '2026-04-01T08:00:00.000Z',
    },
  ];

  private verifyActiveSession(actor: CmsUserRecord): void {
    assertStaffSession(actor, this.sessionExpiredFlag);
    const liveUser = this.users.find((u) => u.id === actor.id);
    if (liveUser && (liveUser.status === 'suspended' || liveUser.status === 'deleted' || !liveUser.is_active)) {
      throw new CmsAuthError('ACCOUNT_SUSPENDED', 'Akun staf Anda telah ditangguhkan oleh Super Admin.');
    }
  }

  private recordAudit(
    actor: CmsUserRecord,
    action: string,
    entityType: CmsAuditLogRecord['entity_type'],
    entityId: string,
    details: string,
  ): void {
    this.auditLogs = [
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        action,
        entity_type: entityType,
        entity_id: entityId,
        user_id: actor.id,
        user_email: actor.email,
        performed_by: actor.id,
        details,
        created_at: new Date().toISOString(),
      },
      ...this.auditLogs,
    ];
  }

  public getCurrentActor(): CmsUserRecord | null {
    if (this.sessionExpiredFlag) return null;
    return this.currentActor;
  }

  public setCurrentActor(actor: CmsUserRecord | null): void {
    this.currentActor = actor;
    this.sessionExpiredFlag = false;
  }

  public expireSession(): void {
    this.sessionExpiredFlag = true;
    this.currentActor = null;
  }

  public async loginStaff(email: string, password: string): Promise<CmsUserRecord> {
    if (!email.trim() || password.length < 6) {
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Email atau kata sandi tidak valid.');
    }
    const found = this.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!found) {
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Akun tidak ditemukan atau kata sandi salah.');
    }
    if (found.status === 'suspended' || found.status === 'deleted' || !found.is_active) {
      throw new CmsAuthError(
        'ACCOUNT_SUSPENDED',
        `Akses Ditolak: Akun telah ditangguhkan (${found.deactivation_reason ?? 'Hubungi Super Admin'}).`,
      );
    }
    if (!canAccessCms(found)) {
      throw new CmsAuthError(
        'CONSUMER_FORBIDDEN',
        'Akses Ditolak: Akun konsumen (role: user) tidak diizinkan masuk ke Web CMS. Gunakan aplikasi Mobile OopsieEats.',
      );
    }
    this.sessionExpiredFlag = false;
    this.currentActor = found;
    return found;
  }

  public async logoutStaff(): Promise<void> {
    this.currentActor = null;
  }

  public async reauthenticateStaff(password: string): Promise<void> {
    if (!password || password === 'wrong-password') {
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Kata sandi konfirmasi tidak cocok.');
    }
  }

  public async getSessionInfo(): Promise<CmsSessionInfo> {
    const now = Date.now();
    return {
      mode: 'in_memory',
      authTimeIso: new Date(now).toISOString(),
      expiresAtIso: new Date(now + 8 * 60 * 60 * 1000).toISOString(),
      remainingMinutes: 480,
      emailVerified: true,
      mfaSupported: false,
      persistenceMode: 'memory',
    };
  }

  public async getDashboardSummary(actor: CmsUserRecord): Promise<CmsDashboardSummary> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'dashboard:view');
    const isAdmin = hasPermission(actor, 'users:read');
    const foodsActive = this.foods.filter((f) => f.is_active).length;
    const foodsUnmappedYolo = this.foods.filter((f) => f.is_active && !f.yolo_class.trim()).length;
    const foodsHighDev = this.foods.filter((f) => {
      const check = validateAtwater(f, this.systemConfig.atwater_max_deviation_percent);
      return !check.isValid;
    }).length;
    return {
      users: isAdmin
        ? {
            total: this.users.length,
            active: this.users.filter((u) => u.status === 'active').length,
            pending_profile: this.users.filter((u) => u.status === 'pending_profile').length,
            suspended: this.users.filter((u) => u.status === 'suspended').length,
            staff_count: this.users.filter((u) => u.role !== 'user').length,
            capped: false,
          }
        : { total: 0, active: 0, pending_profile: 0, suspended: 0, staff_count: 0, capped: false },
      content: {
        articles_total: this.articles.length,
        articles_published: this.articles.filter((a) => a.status === 'published').length,
        articles_in_review: this.articles.filter((a) => a.status === 'in_review').length,
        articles_draft: this.articles.filter((a) => a.status === 'draft').length,
        articles_archived: this.articles.filter((a) => a.status === 'archived').length,
        categories_total: this.categories.length,
        foods_total: this.foods.length,
        foods_active: foodsActive,
        foods_unmapped_yolo: foodsUnmappedYolo,
        foods_high_deviation: foodsHighDev,
        announcements_active: this.announcements.filter((a) => a.is_active).length,
        media_total: this.media.length,
      },
      recent_logs: hasPermission(actor, 'audit_logs:read') ? this.auditLogs.slice(0, 5) : [],
    };
  }

  public async listUsers(actor: CmsUserRecord): Promise<CmsUserRecord[]> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'users:read');
    return [...this.users];
  }

  public async setUserSuspension(
    actor: CmsUserRecord,
    targetUserId: string,
    suspend: boolean,
    reason: string,
  ): Promise<CmsUserRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'users:suspend');

    const target = this.users.find((u) => u.id === targetUserId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Pengguna target tidak ditemukan.');
    }
    if (!canManageTargetUser(actor, target)) {
      throw new CmsAuthError(
        'FORBIDDEN_HIERARCHY',
        'Otorisasi ditolak: Anda tidak memiliki hak untuk mengubah status akun staf atau Super Admin.',
      );
    }
    if (suspend && reason.trim().length < 4) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Alasan penangguhan wajib diisi minimal 4 karakter.');
    }

    const nextStatus = suspend
      ? 'suspended'
      : target.role === 'user' && !target.is_profile_complete
        ? 'pending_profile'
        : 'active';

    const updated: CmsUserRecord = {
      ...target,
      status: nextStatus,
      is_active: !suspend,
      deactivation_reason: suspend ? reason.trim() : undefined,
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };

    this.users = this.users.map((u) => (u.id === targetUserId ? updated : u));
    this.recordAudit(
      actor,
      suspend ? 'USER_SUSPEND' : 'USER_ACTIVATE',
      'user',
      updated.id,
      suspend ? `Menangguhkan ${updated.email}: ${reason.trim()}` : `Mengaktifkan kembali ${updated.email}`,
    );
    return updated;
  }

  public async updateStaffRoleAndPermissions(
    actor: CmsUserRecord,
    targetUserId: string,
    newRole: UserRole,
    permissions: PermissionKey[],
  ): Promise<CmsUserRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'staff:manage', 'Hanya Super Admin yang dapat mengelola role dan permission staf.');

    const target = this.users.find((u) => u.id === targetUserId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Akun target tidak ditemukan.');
    }
    if (!canChangeRoleOrPermissions(actor, target)) {
      throw new CmsAuthError(
        'FORBIDDEN_HIERARCHY',
        'Otorisasi ditolak: Perubahan role sendiri atau tanpa wewenang Super Admin tidak diizinkan.',
      );
    }

    const sanitizedPermissions =
      newRole === 'content_editor'
        ? permissions.filter((p) => p === 'articles:publish')
        : newRole === 'admin'
          ? permissions.filter((p) => p === 'users:profile_photo.read')
          : [];
    const updated: CmsUserRecord = {
      ...target,
      role: newRole,
      status:
        newRole !== 'user' && target.status === 'pending_profile'
          ? 'active'
          : target.status,
      permissions: sanitizedPermissions,
      is_profile_complete: newRole !== 'user' ? true : target.is_profile_complete,
      mfa_enforced:
        newRole !== 'admin' && newRole !== 'super_admin' && target.mfa_enforced === true
          ? false
          : target.mfa_enforced,
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };

    this.users = this.users.map((u) => (u.id === targetUserId ? updated : u));
    this.recordAudit(
      actor,
      'STAFF_ROLE_UPDATE',
      'user',
      updated.id,
      `Role ${target.role} -> ${newRole}; permissions=[${sanitizedPermissions.join(', ')}]`,
    );
    return updated;
  }

  public async getUserProfilePhotoUrl(
    actor: CmsUserRecord,
    targetUserId: string,
  ): Promise<{ url: string; expiresAt: string; source: 'signed_storage' | 'verified_url' } | null> {
    this.verifyActiveSession(actor);
    assertPermission(
      actor,
      'users:profile_photo.read',
      'Otorisasi ditolak: Anda tidak memiliki izin membaca foto profil pengguna.',
    );
    const target = this.users.find((u) => u.id === targetUserId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Pengguna target tidak ditemukan.');
    }
    const expiresAt = new Date(Date.now() + PROFILE_PHOTO_SIGNED_TTL_SECONDS * 1000).toISOString();
    if (target.photo_path) {
      if (!isSafeUserProfilePhotoPath(target.photo_path, target.id)) {
        throw new CmsAuthError('VALIDATION_ERROR', 'Path foto profil pengguna tidak valid.');
      }
      this.recordAudit(
        actor,
        'USER_PROFILE_PHOTO_VIEW',
        'user',
        target.id,
        `Membuka foto profil terproteksi (${target.email}) via signed URL`,
      );
      return {
        url: `https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/sign/food-history-images/${target.photo_path}?token=sim-profile-token`,
        expiresAt,
        source: 'signed_storage',
      };
    }
    if (target.photo_url && isSafeHttpsUrl(target.photo_url)) {
      this.recordAudit(
        actor,
        'USER_PROFILE_PHOTO_VIEW',
        'user',
        target.id,
        `Membuka URL foto profil terverifikasi (${target.email})`,
      );
      return {
        url: target.photo_url,
        expiresAt,
        source: 'verified_url',
      };
    }
    return null;
  }

  public async listFoods(actor: CmsUserRecord): Promise<CmsFoodRecord[]> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'foods:read');
    return [...this.foods];
  }

  public async upsertFood(actor: CmsUserRecord, input: UpsertFoodInput): Promise<CmsFoodRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'foods:write');

    if (!input.name.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Nama makanan wajib diisi.');
    }

    const atwater = validateAtwater(
      {
        calories_per_100g: input.calories_per_100g,
        protein_per_100g: input.protein_per_100g,
        carbs_per_100g: input.carbs_per_100g,
        fat_per_100g: input.fat_per_100g,
      },
      this.systemConfig.atwater_max_deviation_percent,
    );
    if (!atwater.isValid) {
      throw new CmsAuthError('ATWATER_VALIDATION_ERROR', atwater.errorMessage ?? 'Nilai Atwater tidak valid.');
    }

    const id = input.id ?? `food-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const existing = this.foods.find((f) => f.id === id);
    const record: CmsFoodRecord = {
      id,
      name: input.name.trim(),
      name_en: input.name_en?.trim() || undefined,
      category: input.category.trim() || 'Makanan Utama',
      yolo_class: input.yolo_class.trim(),
      calories_per_100g: input.calories_per_100g,
      protein_per_100g: input.protein_per_100g,
      carbs_per_100g: input.carbs_per_100g,
      fat_per_100g: input.fat_per_100g,
      serving_size_g: input.serving_size_g && input.serving_size_g > 0 ? input.serving_size_g : undefined,
      source: input.source?.trim() || undefined,
      has_nutrition_data: true,
      deactivation_reason: input.is_active ? undefined : input.deactivation_reason?.trim() || existing?.deactivation_reason,
      is_active: input.is_active,
      created_at: existing?.created_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };

    const exists = Boolean(existing);
    this.foods = exists ? this.foods.map((f) => (f.id === id ? record : f)) : [record, ...this.foods];
    this.recordAudit(
      actor,
      exists ? 'FOOD_UPSERT' : 'FOOD_UPSERT',
      'food',
      record.id,
      `Simpan ${record.name} (${record.calories_per_100g} kkal/100g)`,
    );
    return record;
  }

  public async toggleFoodActive(
    actor: CmsUserRecord,
    foodId: string,
    isActive: boolean,
    reason?: string,
  ): Promise<CmsFoodRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'foods:write');
    const target = this.foods.find((f) => f.id === foodId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Item makanan tidak ditemukan.');
    }
    const updated: CmsFoodRecord = {
      ...target,
      is_active: isActive,
      deactivation_reason: isActive ? undefined : reason?.trim() || 'Diarsipkan melalui CMS',
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };
    this.foods = this.foods.map((f) => (f.id === foodId ? updated : f));
    this.recordAudit(
      actor,
      'FOOD_STATUS_UPDATE',
      'food',
      updated.id,
      `${isActive ? 'Pulihkan' : 'Arsipkan'} ${updated.name}${updated.deactivation_reason ? `: ${updated.deactivation_reason}` : ''}`,
    );
    return updated;
  }

  public async bulkUpsertFoods(
    actor: CmsUserRecord,
    items: UpsertFoodInput[],
  ): Promise<{ imported: number; failed: number }> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'foods:write');
    let imported = 0;
    let failed = 0;
    for (const item of items) {
      try {
        await this.upsertFood(actor, item);
        imported++;
      } catch {
        failed++;
      }
    }
    return { imported, failed };
  }

  public async deleteFood(actor: CmsUserRecord, foodId: string): Promise<void> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'foods:delete');

    const target = this.foods.find((f) => f.id === foodId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Item makanan tidak ditemukan.');
    }
    this.foods = this.foods.filter((f) => f.id !== foodId);
    this.recordAudit(actor, 'FOOD_DELETE', 'food', target.id, `Menghapus makanan ${target.name} (${target.yolo_class})`);
  }

  public async listCategories(actor: CmsUserRecord): Promise<CmsCategoryRecord[]> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'categories:write');
    return [...this.categories];
  }

  public async upsertCategory(actor: CmsUserRecord, input: UpsertCategoryInput): Promise<CmsCategoryRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'categories:write');

    if (!input.name.trim() || !input.slug.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Nama dan slug kategori wajib diisi.');
    }

    const id = input.id ?? `cat-${Date.now()}`;
    const existing = this.categories.find((c) => c.id === id);
    const record: CmsCategoryRecord = {
      id,
      name: input.name.trim(),
      slug: input.slug.trim().toLowerCase(),
      description: input.description.trim(),
      article_count: existing?.article_count ?? 0,
      updated_at: new Date().toISOString(),
    };

    this.categories = existing
      ? this.categories.map((c) => (c.id === id ? record : c))
      : [record, ...this.categories];
    this.recordAudit(actor, 'CATEGORY_UPSERT', 'category', record.id, `Kategori ${record.name}`);
    return record;
  }

  public async deleteCategory(actor: CmsUserRecord, categoryId: string): Promise<void> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'articles:delete');

    const target = this.categories.find((c) => c.id === categoryId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Kategori tidak ditemukan.');
    }
    this.categories = this.categories.filter((c) => c.id !== categoryId);
    this.recordAudit(actor, 'CATEGORY_DELETE', 'category', target.id, `Menghapus kategori ${target.name}`);
  }

  public async listArticles(actor: CmsUserRecord): Promise<CmsArticleRecord[]> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'articles:write_draft');
    return [...this.articles];
  }

  public async upsertArticle(actor: CmsUserRecord, input: UpsertArticleInput): Promise<CmsArticleRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'articles:write_draft');

    if (!input.title.trim() || !input.content_markdown.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Judul dan konten artikel wajib diisi.');
    }
    if (input.cover_image_url?.trim() && !isSafeHttpsUrl(input.cover_image_url)) {
      throw new CmsAuthError('VALIDATION_ERROR', 'URL gambar sampul harus memakai protokol HTTPS yang valid.');
    }
    if (!canTransitionArticleStatus(actor, input.status)) {
      throw new CmsAuthError(
        'FORBIDDEN_PUBLISH',
        `Otorisasi ditolak: Role ${actor.role} tanpa izin 'articles:publish' tidak dapat mengubah status menjadi '${input.status}'.`,
      );
    }

    const id = input.id ?? `art-${Date.now()}`;
    const existing = this.articles.find((a) => a.id === id);
    const category = this.categories.find((c) => c.id === input.category_id);

    const record: CmsArticleRecord = {
      id,
      title: input.title.trim(),
      slug: input.slug.trim().toLowerCase() || `artikel-${Date.now()}`,
      category_id: input.category_id,
      category_name: category?.name ?? existing?.category_name ?? 'Umum',
      summary: input.summary.trim(),
      content_markdown: input.content_markdown,
      structured_content: input.structured_content ?? existing?.structured_content,
      cover_image_url: input.cover_image_url?.trim() || undefined,
      status: input.status,
      author_id: existing?.author_id ?? actor.id,
      author_name: existing?.author_name ?? actor.name,
      updated_at: new Date().toISOString(),
      published_at:
        input.status === 'published'
          ? existing?.published_at ?? new Date().toISOString()
          : existing?.published_at,
    };

    this.articles = existing
      ? this.articles.map((a) => (a.id === id ? record : a))
      : [record, ...this.articles];
    if (!input.isAutosave) {
      this.recordAudit(
        actor,
        `ARTICLE_${input.status.toUpperCase()}`,
        'article',
        record.id,
        `Artikel "${record.title}" -> ${record.status}`,
      );
    }
    return record;
  }

  public async transitionArticleStatus(
    actor: CmsUserRecord,
    articleId: string,
    nextStatus: ArticleStatus,
  ): Promise<CmsArticleRecord> {
    const existing = this.articles.find((a) => a.id === articleId);
    if (!existing) {
      throw new CmsAuthError('NOT_FOUND', 'Artikel tidak ditemukan.');
    }
    return this.upsertArticle(actor, {
      id: existing.id,
      title: existing.title,
      slug: existing.slug,
      category_id: existing.category_id,
      summary: existing.summary,
      content_markdown: existing.content_markdown,
      cover_image_url: existing.cover_image_url,
      status: nextStatus,
    });
  }

  public async deleteArticle(actor: CmsUserRecord, articleId: string): Promise<void> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'articles:delete');

    const target = this.articles.find((a) => a.id === articleId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Artikel tidak ditemukan.');
    }
    this.articles = this.articles.filter((a) => a.id !== articleId);
    this.recordAudit(actor, 'ARTICLE_DELETE', 'article', target.id, `Menghapus artikel "${target.title}"`);
  }

  public async listAnnouncements(actor: CmsUserRecord): Promise<CmsAnnouncementRecord[]> {
    this.verifyActiveSession(actor);
    assertAnyPermission(actor, ['announcements:write', 'articles:write_draft']);
    return [...this.announcements];
  }

  public async upsertAnnouncement(
    actor: CmsUserRecord,
    input: UpsertAnnouncementInput,
  ): Promise<CmsAnnouncementRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'announcements:write');

    if (!input.title.trim() || !input.body.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Judul dan isi pengumuman wajib diisi.');
    }

    const id = input.id ?? `ann-${Date.now()}`;
    const existing = this.announcements.some((a) => a.id === id);
    const record: CmsAnnouncementRecord = {
      id,
      title: input.title.trim(),
      body: input.body.trim(),
      severity: input.severity,
      is_active: input.is_active,
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };

    this.announcements = existing
      ? this.announcements.map((a) => (a.id === id ? record : a))
      : [record, ...this.announcements];
    this.recordAudit(
      actor,
      existing ? 'ANNOUNCEMENT_UPDATE' : 'ANNOUNCEMENT_CREATE',
      'announcement',
      record.id,
      `Pengumuman "${record.title}" (${record.is_active ? 'AKTIF' : 'NONAKTIF'})`,
    );
    return record;
  }

  public async toggleAnnouncementActive(
    actor: CmsUserRecord,
    announcementId: string,
    isActive: boolean,
  ): Promise<CmsAnnouncementRecord> {
    const existing = this.announcements.find((a) => a.id === announcementId);
    if (!existing) {
      throw new CmsAuthError('NOT_FOUND', 'Pengumuman tidak ditemukan.');
    }
    return this.upsertAnnouncement(actor, {
      id: existing.id,
      title: existing.title,
      body: existing.body,
      severity: existing.severity,
      is_active: isActive,
    });
  }

  public async deleteAnnouncement(actor: CmsUserRecord, announcementId: string): Promise<void> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'announcements:write');

    const target = this.announcements.find((a) => a.id === announcementId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'Pengumuman tidak ditemukan.');
    }
    this.announcements = this.announcements.filter((a) => a.id !== announcementId);
    this.recordAudit(actor, 'ANNOUNCEMENT_DELETE', 'announcement', target.id, `Menghapus pengumuman "${target.title}"`);
  }

  public async listMedia(
    actor: CmsUserRecord,
    options?: { publicOnly?: boolean },
  ): Promise<CmsMediaRecord[]> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'media:upload');
    if (options?.publicOnly) {
      return this.media.filter((m) => Boolean(m.public_url));
    }
    return [...this.media];
  }

  public async uploadMedia(actor: CmsUserRecord, file: UploadMediaInput): Promise<CmsMediaRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'media:upload');

    const check = validateMediaUploadFile(file);
    if (!check.isValid) {
      throw new CmsAuthError('MEDIA_VALIDATION_ERROR', check.errorMessage ?? 'File media tidak valid.');
    }
    if (file.file) {
      const magic = await validateImageMagicBytes(file.file);
      if (!magic.valid) {
        throw new CmsAuthError('MEDIA_VALIDATION_ERROR', magic.message);
      }
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
    const isPublic = file.visibility === 'public';
    const bucket = isPublic ? SUPABASE_PUBLIC_MEDIA_BUCKET : SUPABASE_MEDIA_BUCKET;
    const storagePath = `${isPublic ? 'cms-public-media' : 'cms-media'}/${actor.id}/${Date.now()}-${safeName}`;
    const publicUrl = isPublic
      ? `https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/public/${SUPABASE_PUBLIC_MEDIA_BUCKET}/${storagePath}`
      : undefined;
    const record: CmsMediaRecord = {
      id: `media-${Date.now()}`,
      file_name: safeName,
      storage_path: storagePath,
      signed_url:
        publicUrl ??
        `https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/sign/food-history-images/${storagePath}?token=sim-signed`,
      signed_url_expires_at: new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
      public_url: publicUrl,
      bucket,
      mime_type: file.type,
      size_bytes: file.size,
      uploaded_by: actor.id,
      uploaded_by_name: actor.name,
      created_at: new Date().toISOString(),
    };

    this.media = [record, ...this.media];
    this.recordAudit(
      actor,
      'MEDIA_UPLOAD',
      'media',
      record.id,
      `Mengunggah ${record.file_name} (${Math.round(record.size_bytes / 1024)} KB) ke ${record.storage_path}`,
    );
    return record;
  }

  public async refreshMediaSignedUrl(actor: CmsUserRecord, mediaId: string): Promise<CmsMediaRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'media:upload');
    const target = this.media.find((m) => m.id === mediaId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'File media tidak ditemukan.');
    }
    const refreshed: CmsMediaRecord = {
      ...target,
      signed_url: `https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/sign/food-history-images/${target.storage_path}?token=refreshed-${Date.now()}`,
      signed_url_expires_at: new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
    };
    this.media = this.media.map((m) => (m.id === mediaId ? refreshed : m));
    return refreshed;
  }

  public async deleteMedia(actor: CmsUserRecord, mediaId: string): Promise<void> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'media:delete');

    const target = this.media.find((m) => m.id === mediaId);
    if (!target) {
      throw new CmsAuthError('NOT_FOUND', 'File media tidak ditemukan.');
    }
    this.media = this.media.filter((m) => m.id !== mediaId);
    this.recordAudit(actor, 'MEDIA_DELETE', 'media', target.id, `Menghapus aset media ${target.file_name}`);
  }

  public async getSystemConfig(actor: CmsUserRecord): Promise<CmsSystemConfig> {
    this.verifyActiveSession(actor);
    return { ...this.systemConfig };
  }

  public async updateSystemConfig(
    actor: CmsUserRecord,
    patch: Partial<Pick<CmsSystemConfig, 'maintenance_mode' | 'atwater_max_deviation_percent' | 'global_banner_message'>>,
  ): Promise<CmsSystemConfig> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'system_config:manage');

    const parsedPatch = updateSystemConfigPatchSchema.safeParse(patch);
    if (!parsedPatch.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedPatch.error));
    }

    this.systemConfig = {
      ...this.systemConfig,
      ...parsedPatch.data,
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };

    this.recordAudit(
      actor,
      'SYSTEM_CONFIG_UPDATE',
      'config',
      'global',
      `Maintenance: ${this.systemConfig.maintenance_mode}, Atwater Max Dev: ${this.systemConfig.atwater_max_deviation_percent}%`,
    );
    return { ...this.systemConfig };
  }

  public async listAuditLogs(actor: CmsUserRecord): Promise<CmsAuditLogRecord[]> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'audit_logs:read');
    return [...this.auditLogs];
  }

  public async changePassword(
    actor: CmsUserRecord,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    this.verifyActiveSession(actor);
    if (!currentPassword || currentPassword === 'wrong-password') {
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Kata sandi saat ini tidak valid.');
    }
    const parsedNew = newPasswordSchema.safeParse(newPassword);
    if (!parsedNew.success) {
      throw new CmsAuthError('WEAK_PASSWORD', firstZodErrorMessage(parsedNew.error));
    }
    this.recordAudit(actor, 'ACCOUNT_PASSWORD_CHANGE', 'user', actor.id, 'Staf mengubah kata sandi mandiri');
  }

  public async sendPasswordReset(email: string): Promise<void> {
    const parsed = passwordResetEmailSchema.safeParse({ email });
    if (!parsed.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsed.error));
    }
  }
}

/**
 * Live Firebase Firestore + Supabase Private Storage implementation untuk produksi Web CMS.
 * Seluruh operasi CRUD membaca & menulis langsung ke Firestore dan Supabase Storage
 * dengan penegakan RBAC di client service sekaligus di Firestore Security Rules & Storage RLS.
 */
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 jam absolut
const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 menit idle
const TOKEN_FORCE_REFRESH_INTERVAL_MS = 15 * 60 * 1000; // force-refresh setiap 15 menit
const VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000; // 60 detik cooldown kirim ulang verifikasi
const SESSION_ACTIVITY_STORAGE_KEY = 'oopsieeats_cms_last_activity_ms';

function isTransientNetworkError(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code ?? '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'resource-exhausted' ||
    code === 'auth/network-request-failed'
  );
}

type AuthWithReady = ReturnType<typeof getFirebaseAuth> & {
  authStateReady?: () => Promise<void>;
};

export class FirebaseCmsDataService implements CmsDataService {
  private currentActor: CmsUserRecord | null = null;
  private sessionExpiredFlag = false;

  private expiryListener?: () => void;
  private expiryTimer?: ReturnType<typeof setTimeout>;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private idTokenUnsubscribe?: Unsubscribe;
  private lastActivityMs = Date.now();
  private lastForcedRefreshMs = Date.now();
  private liveSessionInFlight: Promise<void> | null = null;
  private lastVerificationResendMs = 0;

  private pendingMfaResolver: MultiFactorResolver | null = null;
  private pendingTotpSecret: TotpSecret | null = null;

  private readPersistedActivityMs(): number | null {
    try {
      if (typeof sessionStorage === 'undefined') return null;
      const raw = sessionStorage.getItem(SESSION_ACTIVITY_STORAGE_KEY);
      if (!raw) return null;
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  private writePersistedActivityMs(ms: number): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(SESSION_ACTIVITY_STORAGE_KEY, String(ms));
      }
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }
  }

  private clearPersistedActivityMs(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(SESSION_ACTIVITY_STORAGE_KEY);
      }
    } catch {
      // Abaikan jika sessionStorage dibatasi
    }
  }

  public onSessionExpired(callback: () => void): () => void {
    this.expiryListener = callback;
    return () => {
      this.expiryListener = undefined;
    };
  }

  public getCurrentActor(): CmsUserRecord | null {
    if (this.sessionExpiredFlag) return null;
    return this.currentActor;
  }

  public setCurrentActor(actor: CmsUserRecord | null): void {
    this.currentActor = actor ? freezeActor(actor) : null;
    this.sessionExpiredFlag = false;
    this.lastActivityMs = Date.now();
    this.lastForcedRefreshMs = Date.now();
    if (actor) {
      this.writePersistedActivityMs(this.lastActivityMs);
    } else {
      this.clearPersistedActivityMs();
    }
  }

  private clearSessionWatchers(): void {
    clearTimeout(this.expiryTimer);
    clearTimeout(this.idleTimer);
    this.expiryTimer = undefined;
    this.idleTimer = undefined;
    if (this.idTokenUnsubscribe) {
      try {
        this.idTokenUnsubscribe();
      } catch {
        // Abaikan error cleanup listener
      }
      this.idTokenUnsubscribe = undefined;
    }
    this.pendingTotpSecret = null;
  }

  public expireSession(): void {
    this.clearSessionWatchers();
    this.clearPersistedActivityMs();
    this.sessionExpiredFlag = true;
    this.currentActor = null;
    this.expiryListener?.();
  }

  private scheduleIdleTimer(): void {
    clearTimeout(this.idleTimer);
    if (!this.currentActor || this.sessionExpiredFlag) return;
    const elapsed = Math.max(0, Date.now() - this.lastActivityMs);
    const remaining = Math.max(1_000, IDLE_TIMEOUT_MS - elapsed);
    this.idleTimer = setTimeout(() => {
      this.expireSession();
      void signOut(getFirebaseAuth()).catch(() => undefined);
    }, remaining);
  }

  public recordUserActivity(): void {
    if (!this.currentActor || this.sessionExpiredFlag) return;
    const now = Date.now();
    if (now - this.lastActivityMs < 5_000) return;
    this.lastActivityMs = now;
    this.writePersistedActivityMs(now);
    this.scheduleIdleTimer();
  }

  public async validateActiveSession(): Promise<void> {
    if (!this.currentActor || this.sessionExpiredFlag) return;
    try {
      await this.ensureLiveSession(this.currentActor, { forceTokenRefresh: true });
    } catch {
      // ensureLiveSession sudah memicu expireSession() dan signOut() untuk error otorisasi/kedaluwarsa,
      // sedangkan gangguan jaringan sementara dibiarkan tanpa paksa keluar.
    }
  }

  private startSessionWatchers(authMs: number): void {
    this.clearSessionWatchers();
    const auth = getFirebaseAuth();
    this.lastActivityMs = Date.now();
    this.lastForcedRefreshMs = Date.now();
    this.writePersistedActivityMs(this.lastActivityMs);

    const remainingMs = Number.isNaN(authMs)
      ? SESSION_MAX_AGE_MS
      : Math.max(1_000, authMs + SESSION_MAX_AGE_MS - Date.now());

    this.expiryTimer = setTimeout(() => {
      this.expireSession();
      void signOut(auth).catch(() => undefined);
    }, remainingMs);

    this.scheduleIdleTimer();

    // Pantau perubahan/revokasi ID token secara real-time (deteksi logout eksternal atau revokasi token)
    if (typeof onIdTokenChanged === 'function') {
      this.idTokenUnsubscribe = onIdTokenChanged(auth, (firebaseUser) => {
        if (!firebaseUser && this.currentActor && !this.sessionExpiredFlag) {
          this.expireSession();
        }
      });
    }
  }

  /**
   * Memulihkan sesi staf yang tersimpan pada `browserSessionPersistence` saat browser di-refresh.
   * Tetap menegakkan seluruh batas keamanan: idle timeout 30 menit, batas sesi 8 jam,
   * verifikasi email, profil staf aktif dari server Firestore (`getDocFromServer`),
   * dan kebijakan MFA administrator tanpa menulis log `LOGIN_SUCCESS` duplikat.
   */
  public async restoreSession(): Promise<CmsUserRecord | null> {
    const auth = getFirebaseAuth();
    const authWithReady = auth as AuthWithReady;
    if (typeof authWithReady.authStateReady === 'function') {
      await authWithReady.authStateReady();
    } else if (typeof onAuthStateChanged === 'function') {
      await new Promise<void>((resolve) => {
        let settled = false;
        let unsub: Unsubscribe | undefined;
        const finish = () => {
          if (settled) return;
          settled = true;
          try {
            unsub?.();
          } catch {
            // Abaikan error unsubscribe
          }
          resolve();
        };
        const timer = setTimeout(finish, 3000);
        unsub = onAuthStateChanged(auth, () => {
          clearTimeout(timer);
          finish();
        });
      });
    }

    const user = auth.currentUser;
    if (!user) {
      this.clearPersistedActivityMs();
      this.currentActor = null;
      return null;
    }

    const storedActivity = this.readPersistedActivityMs();
    if (storedActivity !== null && Date.now() - storedActivity >= IDLE_TIMEOUT_MS) {
      this.expireSession();
      await signOut(auth).catch(() => undefined);
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi berakhir otomatis karena tidak aktif selama 30 menit.');
    }

    if (!user.emailVerified) {
      this.expireSession();
      await signOut(auth).catch(() => undefined);
      throw new CmsAuthError(
        'EMAIL_NOT_VERIFIED',
        'Email akun staf Anda belum terverifikasi. Silakan verifikasi email lalu masuk kembali.',
      );
    }

    let authMs = NaN;
    let signInSecondFactor: string | null = null;
    try {
      await user.getIdToken(true);
      const tokenResult = await user.getIdTokenResult();
      authMs = Date.parse(tokenResult.authTime);
      const tokenExpMs =
        typeof tokenResult.expirationTime === 'string' ? Date.parse(tokenResult.expirationTime) : NaN;
      if (!Number.isNaN(tokenExpMs) && tokenExpMs <= Date.now()) {
        this.expireSession();
        await signOut(auth).catch(() => undefined);
        throw new CmsAuthError('SESSION_EXPIRED', 'Token autentikasi telah kedaluwarsa. Silakan masuk kembali.');
      }
      if (!Number.isNaN(authMs) && authMs + SESSION_MAX_AGE_MS <= Date.now()) {
        this.expireSession();
        await signOut(auth).catch(() => undefined);
        throw new CmsAuthError('SESSION_EXPIRED', 'Sesi melebihi batas maksimal 8 jam. Silakan masuk kembali.');
      }
      signInSecondFactor = tokenResult.signInSecondFactor ?? null;
    } catch (err) {
      if (err instanceof CmsAuthError) throw err;
      if (isTransientNetworkError(err)) {
        throw new CmsAuthError(
          'NETWORK_ERROR',
          'Gagal menghubungi server autentikasi untuk memulihkan sesi. Periksa koneksi internet lalu muat ulang halaman.',
        );
      }
      this.expireSession();
      await signOut(auth).catch(() => undefined);
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi autentikasi telah berakhir. Silakan masuk kembali.');
    }

    let profile;
    try {
      profile = await getDocFromServer(doc(getFirebaseDb(), 'users', user.uid));
    } catch (err) {
      if (isTransientNetworkError(err)) {
        throw new CmsAuthError(
          'NETWORK_ERROR',
          'Gagal memverifikasi profil staf karena gangguan jaringan sementara. Muat ulang halaman untuk mencoba lagi.',
        );
      }
      this.expireSession();
      await signOut(auth).catch(() => undefined);
      throw new CmsAuthError('SESSION_EXPIRED', 'Gagal memverifikasi akses staf. Silakan masuk kembali.');
    }

    const latest = profile.exists() ? mapFirestoreUser(user.uid, profile.data()) : null;
    if (!latest || !canAccessCms(latest)) {
      this.expireSession();
      await signOut(auth).catch(() => undefined);
      if (latest && (latest.status === 'suspended' || latest.status === 'deleted' || !latest.is_active)) {
        throw new CmsAuthError(
          'ACCOUNT_SUSPENDED',
          'Akun staf Anda telah ditangguhkan atau dinonaktifkan. Hubungi Super Admin.',
        );
      }
      throw new CmsAuthError('SESSION_EXPIRED', 'Akses staf CMS tidak lagi tersedia. Silakan masuk kembali.');
    }

    const requiresMfa =
      (latest.role === 'super_admin' || latest.role === 'admin') && latest.mfa_enforced === true;
    if (requiresMfa && !signInSecondFactor) {
      this.expireSession();
      await signOut(auth).catch(() => undefined);
      throw new CmsAuthError(
        'SESSION_EXPIRED',
        'Kebijakan MFA wajib aktif untuk akun administrator ini. Silakan masuk kembali dengan autentikasi 2 faktor.',
      );
    }

    const frozenActor = freezeActor(latest);
    this.pendingMfaResolver = null;
    this.sessionExpiredFlag = false;
    this.currentActor = frozenActor;
    this.startSessionWatchers(authMs);
    return frozenActor;
  }

  private async ensureLiveSession(
    actor: CmsUserRecord,
    options?: { forceTokenRefresh?: boolean },
  ): Promise<void> {
    if (!options?.forceTokenRefresh && this.liveSessionInFlight) {
      return this.liveSessionInFlight;
    }
    const run = this.verifyLiveSessionOnce(actor, options);
    if (!options?.forceTokenRefresh) {
      this.liveSessionInFlight = run;
    }
    try {
      await run;
    } finally {
      if (this.liveSessionInFlight === run) {
        this.liveSessionInFlight = null;
      }
    }
  }

  private async verifyLiveSessionOnce(
    actor: CmsUserRecord,
    options?: { forceTokenRefresh?: boolean },
  ): Promise<void> {
    assertStaffSession(this.currentActor, this.sessionExpiredFlag);
    const user = getFirebaseAuth().currentUser;
    if (!user?.emailVerified || user.uid !== actor.id || actor !== this.currentActor) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi telah berakhir.');
    }

    const now = Date.now();
    const persistedActivity = this.readPersistedActivityMs();
    const effectiveLastActivity = persistedActivity ?? this.lastActivityMs;
    if (now - effectiveLastActivity >= IDLE_TIMEOUT_MS) {
      this.expireSession();
      await signOut(getFirebaseAuth()).catch(() => undefined);
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi berakhir otomatis karena tidak aktif selama 30 menit.');
    }

    let signInSecondFactor: string | null = null;
    try {
      const shouldForceRefresh =
        Boolean(options?.forceTokenRefresh) ||
        now - this.lastForcedRefreshMs >= TOKEN_FORCE_REFRESH_INTERVAL_MS;
      await user.getIdToken(shouldForceRefresh);
      if (shouldForceRefresh) {
        this.lastForcedRefreshMs = now;
      }
      const tokenResult = await user.getIdTokenResult();
      const authMs = Date.parse(tokenResult.authTime);
      const tokenExpMs =
        typeof tokenResult.expirationTime === 'string' ? Date.parse(tokenResult.expirationTime) : NaN;

      if (!Number.isNaN(tokenExpMs) && tokenExpMs <= Date.now()) {
        this.expireSession();
        await signOut(getFirebaseAuth()).catch(() => undefined);
        throw new CmsAuthError('SESSION_EXPIRED', 'Token autentikasi telah kedaluwarsa. Silakan masuk kembali.');
      }
      if (!Number.isNaN(authMs) && authMs + SESSION_MAX_AGE_MS <= Date.now()) {
        this.expireSession();
        await signOut(getFirebaseAuth()).catch(() => undefined);
        throw new CmsAuthError('SESSION_EXPIRED', 'Sesi melebihi batas maksimal 8 jam. Silakan masuk kembali.');
      }
      signInSecondFactor = tokenResult.signInSecondFactor ?? null;
    } catch (err) {
      if (err instanceof CmsAuthError) throw err;
      if (isTransientNetworkError(err)) {
        throw new CmsAuthError(
          'NETWORK_ERROR',
          'Koneksi ke server autentikasi terganggu sementara. Coba lagi sesaat lagi.',
        );
      }
      this.expireSession();
      await signOut(getFirebaseAuth()).catch(() => undefined);
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi telah berakhir.');
    }

    let profile;
    try {
      profile = await getDocFromServer(doc(getFirebaseDb(), 'users', user.uid));
    } catch (err) {
      if (isTransientNetworkError(err)) {
        throw new CmsAuthError(
          'NETWORK_ERROR',
          'Koneksi ke Firestore terganggu sementara. Coba lagi sesaat lagi.',
        );
      }
      throw err;
    }
    const latest = profile.exists() ? mapFirestoreUser(user.uid, profile.data()) : null;
    if (
      !latest ||
      !canAccessCms(latest) ||
      latest.role !== actor.role ||
      JSON.stringify(latest.permissions) !== JSON.stringify(actor.permissions)
    ) {
      this.expireSession();
      await signOut(getFirebaseAuth()).catch(() => undefined);
      throw new CmsAuthError('SESSION_EXPIRED', 'Akses akun berubah. Silakan masuk kembali.');
    }

    const requiresMfa =
      (latest.role === 'super_admin' || latest.role === 'admin') && latest.mfa_enforced === true;
    if (requiresMfa && !signInSecondFactor) {
      this.expireSession();
      await signOut(getFirebaseAuth()).catch(() => undefined);
      throw new CmsAuthError(
        'SESSION_EXPIRED',
        'Kebijakan MFA wajib aktif untuk akun administrator ini. Silakan masuk kembali dengan autentikasi 2 faktor.',
      );
    }

    this.lastActivityMs = Date.now();
    this.writePersistedActivityMs(this.lastActivityMs);
  }

  private async requireRecentLogin(): Promise<void> {
    const token = await getFirebaseAuth().currentUser?.getIdTokenResult();
    if (!token || Date.parse(token.authTime) + 300_000 <= Date.now()) {
      throw new CmsAuthError(
        'REAUTH_REQUIRED',
        'Demi keamanan, konfirmasi ulang identitas Anda (kata sandi atau akun Google) karena konfirmasi login terakhir lebih dari 5 menit yang lalu.',
      );
    }
  }

  public async reauthenticateStaff(password: string): Promise<void> {
    const parsed = reauthPasswordSchema.safeParse({ password });
    if (!parsed.success) {
      throw new CmsAuthError('INVALID_CREDENTIALS', firstZodErrorMessage(parsed.error));
    }
    const user = getFirebaseAuth().currentUser;
    if (!user || !user.email) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi autentikasi tidak ditemukan. Silakan masuk kembali.');
    }
    try {
      const cred = EmailAuthProvider.credential(user.email, parsed.data.password);
      await reauthenticateWithCredential(user, cred);
      await user.getIdToken(true);
      this.lastForcedRefreshMs = Date.now();
      this.lastActivityMs = Date.now();
      this.writePersistedActivityMs(this.lastActivityMs);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/too-many-requests') {
        throw new CmsAuthError('TOO_MANY_REQUESTS', 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat.');
      }
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Kata sandi konfirmasi tidak cocok.');
    }
  }

  public async reauthenticateWithGoogle(): Promise<void> {
    const user = getFirebaseAuth().currentUser;
    if (!user) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi autentikasi tidak ditemukan. Silakan masuk kembali.');
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters(
      user.email ? { prompt: 'select_account', login_hint: user.email } : { prompt: 'select_account' },
    );
    try {
      const cred = await reauthenticateWithPopup(user, provider, browserPopupRedirectResolver);
      if (cred.user.uid !== user.uid) {
        throw new CmsAuthError('USER_MISMATCH', 'Akun Google yang dipilih tidak cocok dengan sesi staf aktif.');
      }
      await user.getIdToken(true);
      this.lastForcedRefreshMs = Date.now();
      this.lastActivityMs = Date.now();
      this.writePersistedActivityMs(this.lastActivityMs);
    } catch (err: unknown) {
      if (err instanceof CmsAuthError) throw err;
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        throw new CmsAuthError('GOOGLE_POPUP_CANCELLED', 'Konfirmasi dengan Google dibatalkan.');
      }
      if (code === 'auth/popup-blocked') {
        throw new CmsAuthError('GOOGLE_POPUP_BLOCKED', 'Pop-up Google diblokir browser. Izinkan pop-up lalu coba lagi.');
      }
      if (code === 'auth/user-mismatch') {
        throw new CmsAuthError('USER_MISMATCH', 'Pilih akun Google yang sama dengan akun staf yang sedang masuk.');
      }
      if (code === 'auth/too-many-requests') {
        throw new CmsAuthError('TOO_MANY_REQUESTS', 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat.');
      }
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Konfirmasi keamanan dengan Google gagal.');
    }
  }

  private getEnrolledFactorsSafe(user: User): MfaFactorHint[] {
    try {
      if (typeof multiFactor !== 'function') return [];
      const enrolled = multiFactor(user)?.enrolledFactors ?? [];
      return enrolled.map((factor) => ({
        uid: factor.uid,
        factorId: factor.factorId,
        displayName: factor.displayName ?? undefined,
      }));
    } catch {
      return [];
    }
  }

  public async getSessionInfo(): Promise<CmsSessionInfo> {
    const user = getFirebaseAuth().currentUser;
    const appCheckActive = isAppCheckEnabled();
    if (!user) {
      return {
        mode: 'firebase',
        emailVerified: false,
        mfaSupported: false,
        mfaEnforced: false,
        mfaEnrolledFactors: [],
        idleTimeoutMinutes: Math.round(IDLE_TIMEOUT_MS / 60000),
        appCheckEnabled: appCheckActive,
        persistenceMode: 'session',
      };
    }
    const enrolledFactors = this.getEnrolledFactorsSafe(user);
    try {
      const token = await user.getIdTokenResult();
      const authMs = Date.parse(token.authTime);
      const expMs = Number.isNaN(authMs) ? undefined : authMs + SESSION_MAX_AGE_MS;
      const tokenExpMs =
        typeof token.expirationTime === 'string' ? Date.parse(token.expirationTime) : NaN;
      const remainingMinutes = expMs ? Math.max(0, Math.round((expMs - Date.now()) / 60000)) : undefined;
      return {
        mode: 'firebase',
        authTimeIso: Number.isNaN(authMs) ? undefined : new Date(authMs).toISOString(),
        expiresAtIso: expMs ? new Date(expMs).toISOString() : undefined,
        tokenExpiresAtIso: Number.isNaN(tokenExpMs) ? undefined : new Date(tokenExpMs).toISOString(),
        remainingMinutes,
        idleTimeoutMinutes: Math.round(IDLE_TIMEOUT_MS / 60000),
        emailVerified: Boolean(user.emailVerified),
        mfaSupported: Boolean(token.signInSecondFactor) || enrolledFactors.length > 0,
        mfaEnforced: Boolean(this.currentActor?.mfa_enforced),
        mfaEnrolledFactors: enrolledFactors,
        appCheckEnabled: appCheckActive,
        persistenceMode: 'session',
      };
    } catch {
      return {
        mode: 'firebase',
        emailVerified: Boolean(user.emailVerified),
        mfaSupported: enrolledFactors.length > 0,
        mfaEnforced: Boolean(this.currentActor?.mfa_enforced),
        mfaEnrolledFactors: enrolledFactors,
        idleTimeoutMinutes: Math.round(IDLE_TIMEOUT_MS / 60000),
        appCheckEnabled: appCheckActive,
        persistenceMode: 'session',
      };
    }
  }

  private async writeAuditLog(
    actor: CmsUserRecord,
    action: string,
    entityType: CmsAuditLogRecord['entity_type'],
    entityId: string,
    details: string,
    targetUserId?: string,
    targetUserEmail?: string,
    userUpdate?: { ref: DocumentReference; fields: Record<string, unknown> },
  ): Promise<void> {
    const db = getFirebaseDb();
    const id = `log-${Date.now()}-${crypto.randomUUID()}`;
    const payload = {
      id,
      action,
      entity_type: entityType,
      entity_id: entityId,
      user_id: targetUserId ?? actor.id,
      user_email: targetUserEmail ?? actor.email,
      performed_by: actor.id,
      actor_role: actor.role,
      details: details.slice(0, 1000),
      created_at: serverTimestamp(),
    };
    const logRef = doc(db, 'cms_audit_logs', id);
    if (userUpdate) {
      const batch = writeBatch(db);
      batch.update(userUpdate.ref, { ...userUpdate.fields, last_admin_audit_id: id });
      batch.set(logRef, action === 'STAFF_ROLE_UPDATE' ? {
        ...payload, new_role: userUpdate.fields.role, new_permissions: userUpdate.fields.permissions,
      } : payload);
      await batch.commit();
    } else {
      await setDoc(logRef, payload);
    }
  }

  private createMfaChallengeError(err: unknown): CmsAuthError | null {
    const errCode = (err as { code?: string })?.code;
    if (errCode !== 'auth/multi-factor-auth-required' || typeof getMultiFactorResolver !== 'function') {
      return null;
    }
    const resolver = getMultiFactorResolver(getFirebaseAuth(), err as MultiFactorError);
    this.pendingMfaResolver = resolver;
    const hints: MfaFactorHint[] = (resolver.hints ?? []).map((hint) => ({
      uid: hint.uid,
      factorId: hint.factorId,
      displayName: hint.displayName ?? undefined,
    }));
    return new CmsAuthError(
      'MFA_CHALLENGE_REQUIRED',
      'Masukkan kode 6 digit dari aplikasi autentikator Anda untuk menyelesaikan login.',
      { mfaChallenge: { hints } },
    );
  }

  private async completeStaffSignIn(
    user: User,
    options?: { auditDetail?: string; onProfileLookup?: (exists: boolean) => void },
  ): Promise<CmsUserRecord> {
    const snap = await getDocFromServer(doc(getFirebaseDb(), 'users', user.uid));
    const docExists = snap.exists();
    options?.onProfileLookup?.(docExists);
    const actor = docExists ? mapFirestoreUser(user.uid, snap.data()) : null;
    if (!actor || !canAccessCms(actor)) {
      throw new Error('ACCESS_DENIED');
    }
    if (!user.emailVerified) {
      throw new CmsAuthError(
        'EMAIL_NOT_VERIFIED',
        'Email akun staf Anda belum terverifikasi. Gunakan tombol kirim ulang verifikasi untuk menerima tautan resmi dari Firebase.',
      );
    }
    const token = await user.getIdTokenResult();
    const requiresMfa =
      (actor.role === 'super_admin' || actor.role === 'admin') && actor.mfa_enforced === true;
    if (requiresMfa && !token.signInSecondFactor) {
      throw new CmsAuthError(
        'MFA_ENFORCED_REQUIRED',
        'Kebijakan autentikasi 2 faktor (MFA) wajib aktif untuk akun administrator ini. Aktifkan TOTP Authenticator atau hubungi Super Admin.',
      );
    }

    const frozenActor = freezeActor(actor);
    await this.writeAuditLog(
      frozenActor,
      'LOGIN_SUCCESS',
      'user',
      frozenActor.id,
      options?.auditDetail ?? 'Masuk CMS',
    );
    this.pendingMfaResolver = null;
    this.sessionExpiredFlag = false;
    this.currentActor = frozenActor;
    this.startSessionWatchers(Date.parse(token.authTime));
    return frozenActor;
  }

  public async loginStaff(email: string, password: string): Promise<CmsUserRecord> {
    const parsed = loginCredentialsSchema.safeParse({ email, password });
    if (!parsed.success) {
      throw new CmsAuthError('INVALID_CREDENTIALS', firstZodErrorMessage(parsed.error));
    }

    const auth = getFirebaseAuth();
    this.pendingMfaResolver = null;

    try {
      const { user } = await signInWithEmailAndPassword(auth, parsed.data.email, parsed.data.password);
      return await this.completeStaffSignIn(user, { auditDetail: 'Masuk CMS' });
    } catch (err: unknown) {
      const mfaError = this.createMfaChallengeError(err);
      if (mfaError) throw mfaError;

      const errCode = (err as { code?: string })?.code;
      this.expireSession();
      await signOut(auth).catch(() => undefined);

      if (err instanceof CmsAuthError && err.code === 'EMAIL_NOT_VERIFIED') {
        throw err;
      }
      if (errCode === 'auth/too-many-requests') {
        throw new CmsAuthError(
          'TOO_MANY_REQUESTS',
          'Terlalu banyak percobaan masuk yang gagal. Akses sementara dijeda oleh Firebase Authentication. Tunggu beberapa saat atau hubungi Super Admin.',
        );
      }
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Email atau kata sandi salah, atau akses tidak tersedia.');
    }
  }

  public async loginWithGoogle(): Promise<CmsUserRecord> {
    const auth = getFirebaseAuth();
    this.pendingMfaResolver = null;

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    let signedInUser: User | null = null;
    let isNewAuthUser = false;
    let userDocExisted = false;

    try {
      const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      signedInUser = cred.user;
      isNewAuthUser = Boolean(
        typeof getAdditionalUserInfo === 'function' ? getAdditionalUserInfo(cred)?.isNewUser : false,
      );
      return await this.completeStaffSignIn(cred.user, {
        auditDetail: 'Masuk CMS (Google)',
        onProfileLookup: (exists) => {
          userDocExisted = exists;
        },
      });
    } catch (err: unknown) {
      const mfaError = this.createMfaChallengeError(err);
      if (mfaError) throw mfaError;

      const errCode = (err as { code?: string })?.code;

      if (errCode === 'auth/popup-closed-by-user' || errCode === 'auth/cancelled-popup-request') {
        throw new CmsAuthError('GOOGLE_POPUP_CANCELLED', 'Proses masuk dengan Google dibatalkan.');
      }
      if (errCode === 'auth/popup-blocked') {
        throw new CmsAuthError(
          'GOOGLE_POPUP_BLOCKED',
          'Jendela pop-up Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.',
        );
      }

      // Bersihkan sesi & hapus akun Firebase Auth liar yang baru otomatis tercipta untuk email non-CMS.
      // Akun pengguna/staf yang sudah eksis (isNewAuthUser === false atau memiliki dokumen Firestore)
      // TIDAK pernah dihapus — cukup signOut.
      this.expireSession();
      if (signedInUser && isNewAuthUser && !userDocExisted && typeof deleteUser === 'function') {
        await deleteUser(signedInUser).catch(() => undefined);
      }
      await signOut(auth).catch(() => undefined);

      if (err instanceof CmsAuthError && err.code === 'EMAIL_NOT_VERIFIED') {
        throw err;
      }
      if (err instanceof CmsAuthError && err.code === 'MFA_ENFORCED_REQUIRED') {
        throw new CmsAuthError('GOOGLE_ACCESS_DENIED', err.message);
      }
      if (errCode === 'auth/too-many-requests') {
        throw new CmsAuthError(
          'TOO_MANY_REQUESTS',
          'Terlalu banyak percobaan masuk yang gagal. Akses sementara dijeda oleh Firebase Authentication. Tunggu beberapa saat atau hubungi Super Admin.',
        );
      }
      if (errCode === 'auth/unauthorized-domain') {
        throw new CmsAuthError(
          'GOOGLE_UNAUTHORIZED_DOMAIN',
          'Domain portal ini belum terdaftar di Authorized domains pada Firebase Authentication.',
        );
      }
      if (errCode === 'auth/operation-not-allowed') {
        throw new CmsAuthError(
          'GOOGLE_PROVIDER_DISABLED',
          'Metode masuk dengan Google belum diaktifkan di Firebase Authentication.',
        );
      }
      if (errCode === 'auth/network-request-failed') {
        throw new CmsAuthError(
          'GOOGLE_NETWORK_ERROR',
          'Koneksi ke layanan autentikasi Google gagal. Periksa jaringan atau pemblokir iklan lalu coba lagi.',
        );
      }
      if (errCode === 'auth/account-exists-with-different-credential') {
        throw new CmsAuthError(
          'GOOGLE_ACCOUNT_CONFLICT',
          'Gunakan metode masuk Email & Kata Sandi yang terdaftar, atau hubungi Super Admin untuk menautkan akun Google staf Anda.',
        );
      }
      if (signedInUser) {
        throw new CmsAuthError(
          'GOOGLE_ACCESS_DENIED',
          'Akun Google ini tidak memiliki akses staf CMS aktif. Hanya akun staf OopsieEats terdaftar yang diizinkan masuk.',
        );
      }
      throw new CmsAuthError('GOOGLE_SIGN_IN_FAILED', 'Gagal masuk dengan Google. Silakan coba lagi.');
    }
  }

  public async resolveMfaSignIn(otpCode: string, factorUid?: string): Promise<CmsUserRecord> {
    const parsedOtp = totpOtpSchema.safeParse(otpCode);
    if (!parsedOtp.success) {
      throw new CmsAuthError('INVALID_OTP', firstZodErrorMessage(parsedOtp.error));
    }
    const resolver = this.pendingMfaResolver;
    if (!resolver) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi verifikasi MFA tidak ditemukan. Silakan masuk ulang.');
    }

    const totpHint =
      (factorUid ? resolver.hints.find((h) => h.uid === factorUid) : undefined) ??
      resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID) ??
      resolver.hints[0];

    if (!totpHint || totpHint.factorId !== TotpMultiFactorGenerator.FACTOR_ID) {
      throw new CmsAuthError(
        'MFA_UNSUPPORTED_FACTOR',
        'Faktor kedua pada akun ini belum didukung di portal CMS (gunakan aplikasi TOTP Authenticator).',
      );
    }

    const auth = getFirebaseAuth();
    try {
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(totpHint.uid, parsedOtp.data);
      const { user } = await resolver.resolveSignIn(assertion);
      return await this.completeStaffSignIn(user);
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code;
      if (errCode === 'auth/invalid-verification-code') {
        throw new CmsAuthError('INVALID_OTP', 'Kode autentikator tidak cocok atau sudah kedaluwarsa. Coba kode terbaru.');
      }
      if (errCode === 'auth/code-expired' || errCode === 'auth/session-expired') {
        this.pendingMfaResolver = null;
        throw new CmsAuthError('SESSION_EXPIRED', 'Sesi tantangan MFA telah kedaluwarsa. Silakan ulangi proses masuk.');
      }
      if (errCode === 'auth/too-many-requests') {
        this.pendingMfaResolver = null;
        throw new CmsAuthError('TOO_MANY_REQUESTS', 'Terlalu banyak percobaan kode MFA gagal. Tunggu beberapa saat.');
      }
      this.pendingMfaResolver = null;
      this.expireSession();
      await signOut(auth).catch(() => undefined);
      if (err instanceof CmsAuthError && err.code === 'EMAIL_NOT_VERIFIED') {
        throw err;
      }
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Verifikasi MFA gagal atau akses tidak tersedia.');
    }
  }

  public cancelMfaSignIn(): void {
    this.pendingMfaResolver = null;
  }

  public async resendVerificationEmail(email: string, password: string): Promise<void> {
    const parsed = loginCredentialsSchema.safeParse({ email, password });
    if (!parsed.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsed.error));
    }
    const now = Date.now();
    if (now - this.lastVerificationResendMs < VERIFICATION_RESEND_COOLDOWN_MS) {
      const waitSec = Math.ceil((VERIFICATION_RESEND_COOLDOWN_MS - (now - this.lastVerificationResendMs)) / 1000);
      throw new CmsAuthError(
        'TOO_MANY_REQUESTS',
        `Tunggu ${waitSec} detik sebelum mengirim ulang email verifikasi.`,
      );
    }

    const auth = getFirebaseAuth();
    try {
      const { user } = await signInWithEmailAndPassword(auth, parsed.data.email, parsed.data.password);
      const snap = await getDocFromServer(doc(getFirebaseDb(), 'users', user.uid));
      const actor = snap.exists() ? mapFirestoreUser(user.uid, snap.data()) : null;
      if (actor && canAccessCms(actor) && !user.emailVerified) {
        const actionCodeSettings = buildSafeAuthActionCodeSettings();
        if (actionCodeSettings) {
          await sendEmailVerification(user, actionCodeSettings);
        } else {
          await sendEmailVerification(user);
        }
        this.lastVerificationResendMs = Date.now();
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/too-many-requests') {
        throw new CmsAuthError(
          'TOO_MANY_REQUESTS',
          'Terlalu banyak permintaan kirim verifikasi. Tunggu beberapa menit sebelum mencoba lagi.',
        );
      }
      // Anti-enumeration: jangan ungkap status akun selain rate limit
    } finally {
      await signOut(auth).catch(() => undefined);
    }
  }

  public async startTotpMfaEnrollment(): Promise<TotpEnrollmentDraft> {
    if (!this.currentActor) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi tidak aktif.');
    }
    await this.ensureLiveSession(this.currentActor);
    await this.requireRecentLogin();

    const user = getFirebaseAuth().currentUser;
    if (!user || !user.email) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi Firebase tidak ditemukan.');
    }

    try {
      const session = await multiFactor(user).getSession();
      const secret = await TotpMultiFactorGenerator.generateSecret(session);
      this.pendingTotpSecret = secret;
      const otpauthUrl = secret.generateQrCodeUrl(user.email, 'OopsieEats CMS');
      return {
        secretKey: secret.secretKey,
        otpauthUrl,
        accountName: user.email,
      };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (
        code === 'auth/operation-not-allowed' ||
        code === 'auth/unsupported-first-factor' ||
        code === 'auth/admin-restricted-operation'
      ) {
        throw new CmsAuthError(
          'MFA_NOT_ENABLED_ON_PROJECT',
          'TOTP MFA belum diaktifkan pada proyek Firebase ini (memerlukan Firebase Authentication with Identity Platform).',
        );
      }
      if (code === 'auth/requires-recent-login') {
        throw new CmsAuthError(
          'REAUTH_REQUIRED',
          'Masukkan ulang kata sandi Anda sebelum mengaktifkan autentikasi 2 faktor.',
        );
      }
      throw new CmsAuthError('MFA_ENROLL_FAILED', 'Gagal memulai pendaftaran TOTP MFA.');
    }
  }

  public async finalizeTotpMfaEnrollment(otpCode: string, displayName = 'OopsieEats Authenticator'): Promise<void> {
    const parsedOtp = totpOtpSchema.safeParse(otpCode);
    if (!parsedOtp.success) {
      throw new CmsAuthError('INVALID_OTP', firstZodErrorMessage(parsedOtp.error));
    }
    if (!this.currentActor) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi tidak aktif.');
    }
    await this.ensureLiveSession(this.currentActor);
    const user = getFirebaseAuth().currentUser;
    if (!user || !this.pendingTotpSecret) {
      throw new CmsAuthError('MFA_ENROLL_FAILED', 'Sesi pendaftaran TOTP tidak ditemukan. Mulai ulang proses.');
    }

    try {
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(this.pendingTotpSecret, parsedOtp.data);
      await multiFactor(user).enroll(assertion, displayName.trim().slice(0, 60) || 'Authenticator');
      this.pendingTotpSecret = null;
      await user.getIdToken(true);
      await this.writeAuditLog(
        this.currentActor,
        'MFA_ENROLLED',
        'user',
        this.currentActor.id,
        'Mengaktifkan autentikasi 2 faktor (TOTP Authenticator)',
      );
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/invalid-verification-code') {
        throw new CmsAuthError('INVALID_OTP', 'Kode OTP 6 digit tidak valid atau sudah kedaluwarsa.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new CmsAuthError('REAUTH_REQUIRED', 'Masukkan ulang kata sandi sebelum menyelesaikan aktivasi MFA.');
      }
      throw new CmsAuthError('MFA_ENROLL_FAILED', 'Gagal mengaktifkan autentikasi 2 faktor.');
    }
  }

  public async unenrollMfaFactor(factorUid: string): Promise<void> {
    if (!this.currentActor) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi tidak aktif.');
    }
    await this.ensureLiveSession(this.currentActor);
    await this.requireRecentLogin();
    if (this.currentActor.mfa_enforced) {
      throw new CmsAuthError(
        'MFA_POLICY_ENFORCED',
        'Kebijakan MFA wajib aktif pada akun ini dan tidak dapat dinonaktifkan secara mandiri.',
      );
    }
    const user = getFirebaseAuth().currentUser;
    if (!user) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi Firebase tidak ditemukan.');
    }
    try {
      await multiFactor(user).unenroll(factorUid);
      await user.getIdToken(true);
      await this.writeAuditLog(
        this.currentActor,
        'MFA_UNENROLLED',
        'user',
        this.currentActor.id,
        'Menonaktifkan faktor autentikasi 2 faktor (TOTP)',
      );
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/requires-recent-login') {
        throw new CmsAuthError('REAUTH_REQUIRED', 'Masukkan ulang kata sandi sebelum mengubah pengaturan MFA.');
      }
      throw new CmsAuthError('MFA_UNENROLL_FAILED', 'Gagal menonaktifkan faktor MFA.');
    }
  }

  public async logoutStaff(): Promise<void> {
    const actor = this.currentActor;
    this.clearSessionWatchers();
    this.pendingMfaResolver = null;
    try {
      if (actor) {
        await Promise.race([
          this.writeAuditLog(actor, 'LOGOUT', 'user', actor.id, 'Keluar CMS').catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 2000)),
        ]);
      }
    } finally {
      this.currentActor = null;
      this.sessionExpiredFlag = true;
      this.clearPersistedActivityMs();
      await signOut(getFirebaseAuth()).catch(() => undefined);
    }
  }

  public async getDashboardSummary(actor: CmsUserRecord): Promise<CmsDashboardSummary> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'dashboard:view');
    const db = getFirebaseDb();
    const isEditorialCapable = actor.role !== 'staff';

    const [articlesSnap, categoriesSnap, foodsSnap, announcementsSnap, mediaSnap, usersSnap, logsSnap, configSnap] =
      await Promise.all([
        isEditorialCapable ? getDocs(query(collection(db, 'cms_articles'), limit(200))) : Promise.resolve(null),
        isEditorialCapable ? getDocs(query(collection(db, 'cms_categories'), limit(100))) : Promise.resolve(null),
        getDocs(query(collection(db, 'foods'), limit(200))),
        isEditorialCapable ? getDocs(query(collection(db, 'cms_announcements'), limit(100))) : Promise.resolve(null),
        isEditorialCapable ? getDocs(query(collection(db, 'cms_media'), limit(100))) : Promise.resolve(null),
        hasPermission(actor, 'users:read')
          ? getDocs(query(collection(db, 'users'), limit(200)))
          : Promise.resolve(null),
        hasPermission(actor, 'audit_logs:read')
          ? this.readRecentAuditLogs(5)
          : Promise.resolve(null),
        getDoc(doc(db, 'cms_config', 'global')).catch(() => null),
      ]);

    const articles = articlesSnap ? articlesSnap.docs.map((d) => d.data() as Partial<CmsArticleRecord>) : [];
    const announcements = announcementsSnap ? announcementsSnap.docs.map((d) => d.data() as Partial<CmsAnnouncementRecord>) : [];
    const users = usersSnap ? usersSnap.docs.map((d) => mapFirestoreUser(d.id, d.data() as Record<string, unknown>)) : [];
    const maxDev =
      configSnap?.exists() && typeof configSnap.data()?.atwater_max_deviation_percent === 'number'
        ? Number(configSnap.data()?.atwater_max_deviation_percent)
        : 30;
    const foods = foodsSnap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        is_active: data.is_active !== false,
        yolo_class: String(data.yolo_class ?? ''),
        calories_per_100g: Number(data.calories_kcal_per_100g ?? data.calories_per_100g ?? 0),
        protein_per_100g: Number(data.protein_g_per_100g ?? data.protein_per_100g ?? 0),
        carbs_per_100g: Number(data.carbs_g_per_100g ?? data.carbs_per_100g ?? 0),
        fat_per_100g: Number(data.fat_g_per_100g ?? data.fat_per_100g ?? 0),
      };
    });

    return {
      users: usersSnap
        ? {
            total: users.length,
            active: users.filter((u) => u.status === 'active').length,
            pending_profile: users.filter((u) => u.status === 'pending_profile').length,
            suspended: users.filter((u) => u.status === 'suspended').length,
            staff_count: users.filter((u) => u.role !== 'user').length,
            capped: usersSnap.docs.length >= 200,
          }
        : { total: 0, active: 0, pending_profile: 0, suspended: 0, staff_count: 0, capped: false },
      content: {
        articles_total: articles.length,
        articles_published: articles.filter((a) => a.status === 'published').length,
        articles_in_review: articles.filter((a) => a.status === 'in_review').length,
        articles_draft: articles.filter((a) => a.status === 'draft').length,
        articles_archived: articles.filter((a) => a.status === 'archived').length,
        categories_total: categoriesSnap?.size ?? 0,
        foods_total: foods.length,
        foods_active: foods.filter((f) => f.is_active).length,
        foods_unmapped_yolo: foods.filter((f) => f.is_active && !f.yolo_class.trim()).length,
        foods_high_deviation: foods.filter((f) => !validateAtwater(f, maxDev).isValid).length,
        announcements_active: announcements.filter((a) => a.is_active === true).length,
        media_total: mediaSnap?.size ?? 0,
      },
      recent_logs: logsSnap ?? [],
    };
  }

  public async listUsers(actor: CmsUserRecord): Promise<CmsUserRecord[]> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'users:read');
    const db = getFirebaseDb();
    const [staffSnap, recentSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'users'),
          where('role', 'in', ['super_admin', 'admin', 'content_editor', 'staff']),
          limit(200),
        ),
      ),
      getDocs(query(collection(db, 'users'), orderBy('created_at', 'desc'), limit(200))),
    ]);
    const merged = new Map<string, CmsUserRecord>();
    for (const d of [...staffSnap.docs, ...recentSnap.docs]) {
      if (!merged.has(d.id)) {
        merged.set(d.id, mapFirestoreUser(d.id, d.data() as Record<string, unknown>));
      }
    }
    return sortAuditLogsByCreatedAtDesc(Array.from(merged.values()));
  }

  public async setUserSuspension(
    actor: CmsUserRecord,
    targetUserId: string,
    suspend: boolean,
    reason: string,
  ): Promise<CmsUserRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'users:suspend');

    const parsedInput = suspendUserInputSchema.safeParse({ targetUserId, suspend, reason });
    if (!parsedInput.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedInput.error));
    }

    await this.requireRecentLogin();
    const db = getFirebaseDb();
    const ref = doc(db, 'users', parsedInput.data.targetUserId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Pengguna target tidak ditemukan di Firestore.');
    }

    const target = mapFirestoreUser(snap.id, snap.data() as Record<string, unknown>);
    if (!canManageTargetUser(actor, target)) {
      throw new CmsAuthError(
        'FORBIDDEN_HIERARCHY',
        'Otorisasi ditolak: Anda tidak memiliki hak untuk mengubah status akun staf atau Super Admin.',
      );
    }

    const nextStatus = suspend
      ? 'suspended'
      : target.role === 'user' && !target.is_profile_complete
        ? 'pending_profile'
        : 'active';
    const nowIso = new Date().toISOString();

    await this.writeAuditLog(
      actor,
      suspend ? 'USER_SUSPEND' : 'USER_ACTIVATE',
      'user',
      target.id,
      suspend ? `Menangguhkan ${target.email}: ${reason.trim()}` : `Mengaktifkan kembali ${target.email}`,
      target.id,
      target.email,
      { ref, fields: {
      status: nextStatus,
      is_active: !suspend,
      deactivation_reason: suspend ? reason.trim() : null,
      updated_at: nowIso,
      updated_by: actor.id,
} },
    );

    if (
      actor.role === 'super_admin' &&
      (target.role === 'super_admin' || target.role === 'admin' || target.role === 'content_editor')
    ) {
      await syncCmsStaffPermissionsToSupabase(target.id);
    }

    return {
      ...target,
      status: nextStatus,
      is_active: !suspend,
      deactivation_reason: suspend ? reason.trim() : undefined,
      updated_at: nowIso,
      updated_by: actor.id,
    };
  }

  public async updateStaffRoleAndPermissions(
    actor: CmsUserRecord,
    targetUserId: string,
    newRole: UserRole,
    permissions: PermissionKey[],
  ): Promise<CmsUserRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'staff:manage', 'Hanya Super Admin yang dapat mengelola role dan permission staf.');

    const parsedInput = updateStaffRoleInputSchema.safeParse({ targetUserId, newRole, permissions });
    if (!parsedInput.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedInput.error));
    }

    await this.requireRecentLogin();
    const db = getFirebaseDb();
    const ref = doc(db, 'users', parsedInput.data.targetUserId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Akun target tidak ditemukan di Firestore.');
    }

    const rawData = snap.data() as Record<string, unknown>;
    const rawStatus = typeof rawData.status === 'string' ? rawData.status.trim() : '';
    const target = mapFirestoreUser(snap.id, rawData);
    if (!canChangeRoleOrPermissions(actor, target)) {
      throw new CmsAuthError(
        'FORBIDDEN_HIERARCHY',
        'Otorisasi ditolak: Perubahan role sendiri atau tanpa wewenang Super Admin tidak diizinkan.',
      );
    }

    const sanitizedPermissions =
      newRole === 'content_editor'
        ? permissions.filter((p) => p === 'articles:publish')
        : newRole === 'admin'
          ? permissions.filter((p) => p === 'users:profile_photo.read')
          : [];
    const nowIso = new Date().toISOString();
    const nextIsProfileComplete = newRole !== 'user' ? true : target.is_profile_complete;
    const nextStatus =
      newRole !== 'user' &&
      target.status !== 'suspended' &&
      target.status !== 'deleted' &&
      (target.status === 'pending_profile' || !rawStatus)
        ? 'active'
        : target.status;
    const shouldResetMfa =
      newRole !== 'admin' && newRole !== 'super_admin' && target.mfa_enforced === true;
    const updateFields: Record<string, unknown> = {
      role: newRole,
      permissions: sanitizedPermissions,
      is_profile_complete: nextIsProfileComplete,
      updated_at: nowIso,
      updated_by: actor.id,
    };
    if (nextStatus !== rawStatus) {
      updateFields.status = nextStatus;
    }
    if (shouldResetMfa) {
      updateFields.mfa_enforced = false;
    }

    await this.writeAuditLog(
      actor,
      'STAFF_ROLE_UPDATE',
      'user',
      target.id,
      `Role ${target.role} -> ${newRole}; permissions=[${sanitizedPermissions.join(', ')}]`,
      target.id,
      target.email,
      { ref, fields: updateFields },
    );

    await syncCmsStaffPermissionsToSupabase(target.id);

    return {
      ...target,
      role: newRole,
      status: nextStatus,
      permissions: sanitizedPermissions,
      is_profile_complete: nextIsProfileComplete,
      mfa_enforced: shouldResetMfa ? false : target.mfa_enforced,
      updated_at: nowIso,
      updated_by: actor.id,
    };
  }

  public async getUserProfilePhotoUrl(
    actor: CmsUserRecord,
    targetUserId: string,
  ): Promise<{ url: string; expiresAt: string; source: 'signed_storage' | 'verified_url' } | null> {
    await this.ensureLiveSession(actor);
    assertPermission(
      actor,
      'users:profile_photo.read',
      'Otorisasi ditolak: Anda tidak memiliki izin membaca foto profil pengguna.',
    );
    const db = getFirebaseDb();
    const snap = await getDoc(doc(db, 'users', targetUserId));
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Pengguna target tidak ditemukan di Firestore.');
    }
    const target = mapFirestoreUser(snap.id, snap.data() as Record<string, unknown>);
    if (target.photo_path) {
      const signed = await createSignedUserProfilePhotoUrl(target.photo_path, target.id);
      await this.writeAuditLog(
        actor,
        'USER_PROFILE_PHOTO_VIEW',
        'user',
        target.id,
        `Membuka foto profil terproteksi (${target.email}) via signed URL 120d`,
        target.id,
        target.email,
      );
      return {
        url: signed.signedUrl,
        expiresAt: signed.expiresAt,
        source: 'signed_storage',
      };
    }
    if (target.photo_url && isSafeHttpsUrl(target.photo_url)) {
      await this.writeAuditLog(
        actor,
        'USER_PROFILE_PHOTO_VIEW',
        'user',
        target.id,
        `Membuka URL foto profil terverifikasi (${target.email})`,
        target.id,
        target.email,
      );
      return {
        url: target.photo_url,
        expiresAt: new Date(Date.now() + PROFILE_PHOTO_SIGNED_TTL_SECONDS * 1000).toISOString(),
        source: 'verified_url',
      };
    }
    return null;
  }

  public async getUserProfilePhotoUrlsBatch(
    actor: CmsUserRecord,
    targets: Array<{ targetUserId: string; storagePath: string }>,
    expiresInSeconds = PROFILE_PHOTO_SIGNED_TTL_SECONDS,
  ): Promise<Record<string, { url: string; expiresAt: string }>> {
    await this.ensureLiveSession(actor);
    assertPermission(
      actor,
      'users:profile_photo.read',
      'Otorisasi ditolak: Anda tidak memiliki izin membaca foto profil pengguna.',
    );
    if (targets.length === 0) return {};
    const signed = await createSignedUserProfilePhotoUrlsBatch(targets, expiresInSeconds);
    const out: Record<string, { url: string; expiresAt: string }> = {};
    for (const [uid, entry] of Object.entries(signed)) {
      if (entry?.signedUrl) {
        out[uid] = { url: entry.signedUrl, expiresAt: entry.expiresAt };
      }
    }
    const count = Object.keys(out).length;
    if (count > 0) {
      await this.writeAuditLog(
        actor,
        'USER_PROFILE_PHOTO_VIEW',
        'user',
        'batch',
        `Batch preview ${count} foto profil pengguna via signed URL`,
      );
    }
    return out;
  }

  public async listFoods(actor: CmsUserRecord): Promise<CmsFoodRecord[]> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'foods:read');
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'foods'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        name: String(data.name ?? ''),
        name_en: typeof data.name_en === 'string' && data.name_en.trim() ? data.name_en : undefined,
        category: String(data.category ?? 'Makanan Utama'),
        yolo_class: String(data.yolo_class ?? ''),
        calories_per_100g: Number(data.calories_kcal_per_100g ?? data.calories_per_100g ?? 0),
        protein_per_100g: Number(data.protein_g_per_100g ?? data.protein_per_100g ?? 0),
        carbs_per_100g: Number(data.carbs_g_per_100g ?? data.carbs_per_100g ?? 0),
        fat_per_100g: Number(data.fat_g_per_100g ?? data.fat_per_100g ?? 0),
        serving_size_g: typeof data.serving_size_g === 'number' ? data.serving_size_g : undefined,
        source: typeof data.source === 'string' && data.source.trim() ? data.source : undefined,
        has_nutrition_data:
          typeof data.has_nutrition_data === 'boolean' ? data.has_nutrition_data : true,
        deactivation_reason:
          typeof data.deactivation_reason === 'string' && data.deactivation_reason.trim()
            ? data.deactivation_reason
            : undefined,
        is_active: data.is_active !== false,
        created_at: normalizeAuditLogCreatedAt(data.created_at) || undefined,
        updated_at: normalizeAuditLogCreatedAt(data.updated_at) || String(data.updated_at ?? ''),
        updated_by: String(data.updated_by ?? ''),
      };
    });
  }

  public async upsertFood(actor: CmsUserRecord, input: UpsertFoodInput): Promise<CmsFoodRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'foods:write');

    const parsedFood = upsertFoodInputSchema.safeParse(input);
    if (!parsedFood.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedFood.error));
    }

    const config = await this.getSystemConfig(actor);
    const atwater = validateAtwater(
      {
        calories_per_100g: input.calories_per_100g,
        protein_per_100g: input.protein_per_100g,
        carbs_per_100g: input.carbs_per_100g,
        fat_per_100g: input.fat_per_100g,
      },
      config.atwater_max_deviation_percent,
    );
    if (!atwater.isValid) {
      throw new CmsAuthError('ATWATER_VALIDATION_ERROR', atwater.errorMessage ?? 'Nilai Atwater tidak valid.');
    }

    const db = getFirebaseDb();
    const existingSnap = input.id ? await getDoc(doc(db, 'foods', input.id)) : null;
    const existingData = existingSnap?.exists() ? (existingSnap.data() as Record<string, unknown>) : null;
    const existingNumericId =
      typeof existingData?.id === 'number' && Number.isFinite(existingData.id) ? existingData.id : null;
    const numericId =
      existingNumericId ?? (input.id && /^\d+$/.test(input.id) ? Number(input.id) : Date.now());
    const id = input.id ?? String(numericId);
    const nowIso = new Date().toISOString();
    const createdAt = normalizeAuditLogCreatedAt(existingData?.created_at) || nowIso;
    const hasNutrition =
      input.calories_per_100g > 0 ||
      input.protein_per_100g > 0 ||
      input.carbs_per_100g > 0 ||
      input.fat_per_100g > 0;

    const record: CmsFoodRecord = {
      id,
      name: input.name.trim(),
      name_en: input.name_en?.trim() || undefined,
      category: input.category.trim() || 'Makanan Utama',
      yolo_class: input.yolo_class.trim(),
      calories_per_100g: input.calories_per_100g,
      protein_per_100g: input.protein_per_100g,
      carbs_per_100g: input.carbs_per_100g,
      fat_per_100g: input.fat_per_100g,
      serving_size_g:
        typeof input.serving_size_g === 'number' && input.serving_size_g > 0
          ? input.serving_size_g
          : undefined,
      source: input.source?.trim() || 'Manual CMS',
      has_nutrition_data: hasNutrition,
      deactivation_reason: !input.is_active ? input.deactivation_reason?.trim() || undefined : undefined,
      is_active: input.is_active,
      created_at: createdAt,
      updated_at: nowIso,
      updated_by: actor.id,
    };

    // Dual-write field Flutter (`calories_kcal_per_100g`, `protein_g_per_100g`, `carbs_g_per_100g`, `fat_g_per_100g`, int `id`)
    const payload = stripUndefined({
      id: numericId,
      name: record.name,
      name_en: record.name_en ?? null,
      category: record.category,
      yolo_class: record.yolo_class,
      calories_kcal_per_100g: record.calories_per_100g,
      protein_g_per_100g: record.protein_per_100g,
      carbs_g_per_100g: record.carbs_per_100g,
      fat_g_per_100g: record.fat_per_100g,
      calories_per_100g: record.calories_per_100g,
      protein_per_100g: record.protein_per_100g,
      carbs_per_100g: record.carbs_per_100g,
      fat_per_100g: record.fat_per_100g,
      serving_size_g: record.serving_size_g ?? null,
      source: record.source,
      has_nutrition_data: record.has_nutrition_data,
      deactivation_reason: record.is_active ? null : (record.deactivation_reason ?? null),
      is_active: record.is_active,
      created_at: createdAt,
      updated_at: nowIso,
      updated_by: actor.id,
    });

    await setDoc(doc(db, 'foods', id), payload, { merge: true });
    await this.writeAuditLog(
      actor,
      'FOOD_UPSERT',
      'food',
      id,
      `Simpan ${record.name} (${record.calories_per_100g} kkal/100g)`,
    );
    return record;
  }

  public async toggleFoodActive(
    actor: CmsUserRecord,
    foodId: string,
    isActive: boolean,
    reason?: string,
  ): Promise<CmsFoodRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'foods:write');
    const db = getFirebaseDb();
    const ref = doc(db, 'foods', foodId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Item makanan tidak ditemukan.');
    }
    const data = snap.data() as Record<string, unknown>;
    const nowIso = new Date().toISOString();
    const cleanReason = !isActive ? reason?.trim() || undefined : undefined;
    const payload = stripUndefined({
      is_active: isActive,
      deactivation_reason: isActive ? null : (cleanReason ?? null),
      updated_at: nowIso,
      updated_by: actor.id,
    });
    await setDoc(ref, payload, { merge: true });
    await this.writeAuditLog(
      actor,
      'FOOD_STATUS_UPDATE',
      'food',
      foodId,
      isActive
        ? `Mengaktifkan kembali makanan ${String(data.name ?? foodId)}`
        : `Menonaktifkan makanan ${String(data.name ?? foodId)}${cleanReason ? `: ${cleanReason}` : ''}`,
    );
    return {
      id: snap.id,
      name: String(data.name ?? ''),
      name_en: typeof data.name_en === 'string' && data.name_en.trim() ? data.name_en : undefined,
      category: String(data.category ?? 'Makanan Utama'),
      yolo_class: String(data.yolo_class ?? ''),
      calories_per_100g: Number(data.calories_kcal_per_100g ?? data.calories_per_100g ?? 0),
      protein_per_100g: Number(data.protein_g_per_100g ?? data.protein_per_100g ?? 0),
      carbs_per_100g: Number(data.carbs_g_per_100g ?? data.carbs_per_100g ?? 0),
      fat_per_100g: Number(data.fat_g_per_100g ?? data.fat_per_100g ?? 0),
      serving_size_g: typeof data.serving_size_g === 'number' ? data.serving_size_g : undefined,
      source: typeof data.source === 'string' && data.source.trim() ? data.source : undefined,
      has_nutrition_data: typeof data.has_nutrition_data === 'boolean' ? data.has_nutrition_data : true,
      deactivation_reason: cleanReason,
      is_active: isActive,
      created_at: normalizeAuditLogCreatedAt(data.created_at) || undefined,
      updated_at: nowIso,
      updated_by: actor.id,
    };
  }

  public async bulkUpsertFoods(
    actor: CmsUserRecord,
    items: UpsertFoodInput[],
  ): Promise<{ imported: number; failed: number }> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'foods:write');
    if (items.length === 0) return { imported: 0, failed: 0 };

    const config = await this.getSystemConfig(actor);
    const db = getFirebaseDb();
    const nowIso = new Date().toISOString();
    let imported = 0;
    let failed = 0;
    const writes: Array<{ ref: DocumentReference; payload: Record<string, unknown> }> = [];
    const baseNumericId = Date.now();

    for (let i = 0; i < items.length; i++) {
      const input = items[i];
      try {
        const parsedFood = upsertFoodInputSchema.safeParse(input);
        if (!parsedFood.success) {
          failed += 1;
          continue;
        }
        const atwater = validateAtwater(
          {
            calories_per_100g: input.calories_per_100g,
            protein_per_100g: input.protein_per_100g,
            carbs_per_100g: input.carbs_per_100g,
            fat_per_100g: input.fat_per_100g,
          },
          config.atwater_max_deviation_percent,
        );
        if (!atwater.isValid) {
          failed += 1;
          continue;
        }
        const numericId =
          input.id && /^\d+$/.test(input.id) ? Number(input.id) : baseNumericId + i;
        const id = input.id ?? String(numericId);
        const hasNutrition =
          input.calories_per_100g > 0 ||
          input.protein_per_100g > 0 ||
          input.carbs_per_100g > 0 ||
          input.fat_per_100g > 0;
        const payload = stripUndefined({
          id: numericId,
          name: input.name.trim(),
          name_en: input.name_en?.trim() || null,
          category: input.category.trim() || 'Makanan Utama',
          yolo_class: input.yolo_class.trim(),
          calories_kcal_per_100g: input.calories_per_100g,
          protein_g_per_100g: input.protein_per_100g,
          carbs_g_per_100g: input.carbs_per_100g,
          fat_g_per_100g: input.fat_per_100g,
          calories_per_100g: input.calories_per_100g,
          protein_per_100g: input.protein_per_100g,
          carbs_per_100g: input.carbs_per_100g,
          fat_per_100g: input.fat_per_100g,
          serving_size_g:
            typeof input.serving_size_g === 'number' && input.serving_size_g > 0
              ? input.serving_size_g
              : null,
          source: input.source?.trim() || 'Bulk Import CMS',
          has_nutrition_data: hasNutrition,
          deactivation_reason: input.is_active ? null : (input.deactivation_reason?.trim() || null),
          is_active: input.is_active,
          created_at: nowIso,
          updated_at: nowIso,
          updated_by: actor.id,
        });
        writes.push({ ref: doc(db, 'foods', id), payload });
      } catch (err) {
        if (
          err instanceof CmsAuthError &&
          ['SESSION_EXPIRED', 'ACCOUNT_SUSPENDED', 'CONSUMER_FORBIDDEN', 'FORBIDDEN_PERMISSION'].includes(err.code)
        ) {
          throw err;
        }
        failed += 1;
      }
    }

    const chunkSize = 400;
    for (let i = 0; i < writes.length; i += chunkSize) {
      const chunk = writes.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const entry of chunk) {
        batch.set(entry.ref, entry.payload, { merge: true });
      }
      await batch.commit();
      imported += chunk.length;
    }

    if (imported > 0) {
      await this.writeAuditLog(
        actor,
        'FOOD_BULK_UPSERT',
        'food',
        'bulk',
        `Bulk import makanan: ${imported} berhasil, ${failed} gagal`,
      );
    }

    return { imported, failed };
  }

  public async deleteFood(actor: CmsUserRecord, foodId: string): Promise<void> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'foods:delete');
    const db = getFirebaseDb();
    const ref = doc(db, 'foods', foodId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Item makanan tidak ditemukan.');
    }
    await deleteDoc(ref);
    await this.writeAuditLog(actor, 'FOOD_DELETE', 'food', foodId, `Menghapus makanan ${foodId}`);
  }

  public async listCategories(actor: CmsUserRecord): Promise<CmsCategoryRecord[]> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'categories:write');
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'cms_categories'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        name: String(data.name ?? ''),
        slug: String(data.slug ?? d.id),
        description: String(data.description ?? ''),
        article_count: Number(data.article_count ?? 0),
        updated_at: normalizeAuditLogCreatedAt(data.updated_at),
      };
    });
  }

  public async upsertCategory(actor: CmsUserRecord, input: UpsertCategoryInput): Promise<CmsCategoryRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'categories:write');

    const parsedCategory = upsertCategoryInputSchema.safeParse(input);
    if (!parsedCategory.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedCategory.error));
    }

    const db = getFirebaseDb();
    const fallbackNumericId = Date.now();
    const id = input.id ?? String(fallbackNumericId);

    // Baca dokumen lama agar `article_count` (dihitung pipeline artikel) dan
    // `created_at` tidak ter-reset saat edit kategori.
    const existingSnap = input.id ? await getDoc(doc(db, 'cms_categories', id)) : null;
    const existingData = existingSnap?.exists() ? (existingSnap.data() as Record<string, unknown>) : null;
    // Pertahankan `id` integer lama agar referensi `article.category_id` Flutter tidak putus.
    const existingNumericId =
      typeof existingData?.id === 'number' && Number.isFinite(existingData.id) ? existingData.id : null;
    const numericId =
      existingNumericId ?? (input.id && /^\d+$/.test(input.id) ? Number(input.id) : fallbackNumericId);
    const nowIso = new Date().toISOString();
    const preserved = resolveCategoryPreservedFields(existingData, nowIso);

    const record: CmsCategoryRecord = {
      id,
      name: input.name.trim(),
      slug: input.slug.trim().toLowerCase(),
      description: input.description.trim(),
      article_count: preserved.article_count,
      updated_at: nowIso,
    };
    // Simpan `id` sebagai integer agar kompatibel dengan `CategoryItem.fromJson` di Flutter (`json['id'] as int`)
    await setDoc(
      doc(db, 'cms_categories', id),
      { ...record, id: numericId, created_at: preserved.created_at },
      { merge: true },
    );
    await this.writeAuditLog(
      actor,
      'CATEGORY_UPSERT',
      'category',
      id,
      `Kategori ${record.name}`,
    );
    return record;
  }

  public async deleteCategory(actor: CmsUserRecord, categoryId: string): Promise<void> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'articles:delete');
    const db = getFirebaseDb();
    await deleteDoc(doc(db, 'cms_categories', categoryId));
    await this.writeAuditLog(actor, 'CATEGORY_DELETE', 'category', categoryId, `Menghapus kategori ${categoryId}`);
  }

  public async listArticles(actor: CmsUserRecord): Promise<CmsArticleRecord[]> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'articles:write_draft');
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'cms_articles'), orderBy('updated_at', 'desc'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawContent = typeof data.content === 'string' ? data.content : '';
      const isStructuredV2 = rawContent.trim().startsWith('{"version":2');
      return {
        id: d.id,
        title: String(data.title ?? ''),
        slug: String(data.slug ?? d.id),
        category_id: data.category_id != null ? String(data.category_id) : '',
        category_name: String(data.category_name ?? 'Umum'),
        summary: String(data.summary ?? data.excerpt ?? ''),
        content_markdown: String(data.content_markdown ?? (isStructuredV2 ? '' : rawContent)),
        structured_content: isStructuredV2 ? rawContent : undefined,
        cover_image_url: typeof data.cover_image_url === 'string' ? data.cover_image_url : undefined,
        status: (data.status as ArticleStatus) ?? 'draft',
        author_id: String(data.author_id ?? ''),
        author_name: String(data.author_name ?? 'Staf'),
        updated_at: normalizeAuditLogCreatedAt(data.updated_at),
        published_at: normalizeAuditLogCreatedAt(data.published_at) || undefined,
      };
    });
  }

  public async upsertArticle(actor: CmsUserRecord, input: UpsertArticleInput): Promise<CmsArticleRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'articles:write_draft');

    const parsedArticle = upsertArticleInputSchema.safeParse(input);
    if (!parsedArticle.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedArticle.error));
    }
    const cleanCover = input.cover_image_url?.trim() || undefined;
    if (!canTransitionArticleStatus(actor, input.status)) {
      throw new CmsAuthError(
        'FORBIDDEN_PUBLISH',
        `Otorisasi ditolak: Role ${actor.role} tanpa izin 'articles:publish' tidak dapat mengubah status menjadi '${input.status}'.`,
      );
    }

    const db = getFirebaseDb();
    const fallbackNumericId = Date.now();
    const id = input.id ?? String(fallbackNumericId);
    const existingSnap = input.id ? await getDoc(doc(db, 'cms_articles', id)) : null;
    const existingData = existingSnap?.exists() ? (existingSnap.data() as Record<string, unknown>) : null;
    const existingNumericId =
      typeof existingData?.id === 'number' && Number.isFinite(existingData.id) ? existingData.id : null;
    const numericId =
      existingNumericId ?? (input.id && /^\d+$/.test(input.id) ? Number(input.id) : fallbackNumericId);
    const nowIso = new Date().toISOString();

    let numericCategoryId = /^\d+$/.test(input.category_id) ? Number(input.category_id) : null;
    let categoryName =
      typeof existingData?.category_name === 'string' && existingData.category_name
        ? existingData.category_name
        : 'Umum';
    if (input.category_id) {
      try {
        const categorySnap = await getDoc(doc(db, 'cms_categories', input.category_id));
        if (categorySnap.exists()) {
          const categoryData = categorySnap.data() as Record<string, unknown>;
          if (typeof categoryData.name === 'string' && categoryData.name) {
            categoryName = categoryData.name;
          }
          if (numericCategoryId === null && typeof categoryData.id === 'number') {
            numericCategoryId = categoryData.id;
          }
        }
      } catch {
        // Best-effort: simpan artikel walau metadata kategori gagal dibaca.
      }
    }

    const existingPublishedAt = normalizeAuditLogCreatedAt(existingData?.published_at);
    const publishedAt =
      input.status === 'published'
        ? (existingPublishedAt || nowIso)
        : (existingPublishedAt || undefined);

    const structuredContent =
      input.structured_content ??
      (typeof existingData?.content === 'string' && existingData.content.trim().startsWith('{"version":2')
        ? existingData.content
        : undefined);

    const record: CmsArticleRecord = {
      id,
      title: input.title.trim(),
      slug: input.slug.trim().toLowerCase() || `artikel-${numericId}`,
      category_id: input.category_id,
      category_name: categoryName,
      summary: input.summary.trim(),
      content_markdown: input.content_markdown,
      structured_content: structuredContent,
      cover_image_url: cleanCover,
      status: input.status,
      author_id: String(existingData?.author_id ?? actor.id),
      author_name: String(existingData?.author_name ?? actor.name),
      updated_at: nowIso,
      published_at: publishedAt,
    };

    const resolvedCategoryId =
      numericCategoryId !== null
        ? numericCategoryId
        : (input.category_id ? (existingData?.category_id ?? input.category_id) : null);

    const { structured_content: _omitStructured, ...firestoreRecord } = record;
    const payload = stripUndefined({
      ...firestoreRecord,
      id: numericId,
      category_id: resolvedCategoryId,
      excerpt: record.summary,
      content: structuredContent ?? record.content_markdown,
      cover_image_url: cleanCover ?? null,
      created_at: existingData?.created_at ?? nowIso,
    });

    await setDoc(doc(db, 'cms_articles', id), payload, { merge: true });

    if (!input.isAutosave) {
      await this.writeAuditLog(
        actor,
        'ARTICLE_UPSERT',
        'article',
        id,
        `Artikel "${record.title}" -> ${record.status}`,
      );
    }
    return record;
  }

  public async transitionArticleStatus(
    actor: CmsUserRecord,
    articleId: string,
    nextStatus: ArticleStatus,
  ): Promise<CmsArticleRecord> {
    await this.ensureLiveSession(actor);
    if (!canTransitionArticleStatus(actor, nextStatus)) {
      throw new CmsAuthError(
        'FORBIDDEN_PUBLISH',
        `Otorisasi ditolak: Role ${actor.role} tidak memiliki izin mengubah status artikel menjadi '${nextStatus}'.`,
      );
    }

    const db = getFirebaseDb();
    const ref = doc(db, 'cms_articles', articleId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Artikel tidak ditemukan.');
    }
    const data = snap.data() as Record<string, unknown>;
    const nowIso = new Date().toISOString();
    const publishedAt =
      nextStatus === 'published'
        ? (typeof data.published_at === 'string' ? data.published_at : nowIso)
        : (typeof data.published_at === 'string' ? data.published_at : undefined);

    const payload = stripUndefined({
      status: nextStatus,
      updated_at: nowIso,
      published_at: publishedAt,
    });
    await setDoc(ref, payload, { merge: true });
    await this.writeAuditLog(
      actor,
      'ARTICLE_STATUS_UPDATE',
      'article',
      articleId,
      `Status artikel "${String(data.title ?? articleId)}" -> ${nextStatus}`,
    );

    return {
      id: snap.id,
      title: String(data.title ?? ''),
      slug: String(data.slug ?? snap.id),
      category_id: data.category_id != null ? String(data.category_id) : '',
      category_name: String(data.category_name ?? 'Umum'),
      summary: String(data.summary ?? data.excerpt ?? ''),
      content_markdown: String(data.content_markdown ?? data.content ?? ''),
      cover_image_url: typeof data.cover_image_url === 'string' ? data.cover_image_url : undefined,
      status: nextStatus,
      author_id: String(data.author_id ?? ''),
      author_name: String(data.author_name ?? 'Staf'),
      updated_at: nowIso,
      published_at: publishedAt,
    };
  }

  public async deleteArticle(actor: CmsUserRecord, articleId: string): Promise<void> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'articles:delete');
    const db = getFirebaseDb();
    await deleteDoc(doc(db, 'cms_articles', articleId));
    await this.writeAuditLog(actor, 'ARTICLE_DELETE', 'article', articleId, `Menghapus artikel ${articleId}`);
  }

  public async listAnnouncements(actor: CmsUserRecord): Promise<CmsAnnouncementRecord[]> {
    await this.ensureLiveSession(actor);
    assertAnyPermission(actor, ['announcements:write', 'articles:write_draft']);
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'cms_announcements'), orderBy('updated_at', 'desc'), limit(100)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        title: String(data.title ?? ''),
        body: String(data.body ?? data.message ?? ''),
        severity: ((data.severity ?? data.type) as CmsAnnouncementRecord['severity']) ?? 'info',
        is_active: data.is_active !== false,
        updated_at: normalizeAuditLogCreatedAt(data.updated_at),
        updated_by: String(data.updated_by ?? ''),
      };
    });
  }

  public async upsertAnnouncement(
    actor: CmsUserRecord,
    input: UpsertAnnouncementInput,
  ): Promise<CmsAnnouncementRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'announcements:write');

    const parsedAnn = upsertAnnouncementInputSchema.safeParse(input);
    if (!parsedAnn.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedAnn.error));
    }

    const db = getFirebaseDb();
    const fallbackNumericId = Date.now();
    const id = input.id ?? String(fallbackNumericId);
    const existingSnap = input.id ? await getDoc(doc(db, 'cms_announcements', id)) : null;
    const existingData = existingSnap?.exists() ? (existingSnap.data() as Record<string, unknown>) : null;
    const existingNumericId =
      typeof existingData?.id === 'number' && Number.isFinite(existingData.id) ? existingData.id : null;
    const numericId =
      existingNumericId ?? (input.id && /^\d+$/.test(input.id) ? Number(input.id) : fallbackNumericId);
    const nowIso = new Date().toISOString();
    const record: CmsAnnouncementRecord = {
      id,
      title: input.title.trim(),
      body: input.body.trim(),
      severity: input.severity,
      is_active: input.is_active,
      updated_at: nowIso,
      updated_by: actor.id,
    };

    // Dual-write `message`, `type`, `id` (int) agar kompatibel dengan `AnnouncementItem.fromJson` di Flutter
    await setDoc(
      doc(db, 'cms_announcements', id),
      stripUndefined({
        ...record,
        id: numericId,
        message: record.body,
        type: record.severity,
        created_at: normalizeAuditLogCreatedAt(existingData?.created_at) || nowIso,
      }),
      { merge: true },
    );
    await this.writeAuditLog(
      actor,
      input.id ? 'ANNOUNCEMENT_UPDATE' : 'ANNOUNCEMENT_CREATE',
      'announcement',
      id,
      `Pengumuman "${record.title}" (${record.is_active ? 'AKTIF' : 'NONAKTIF'})`,
    );
    return record;
  }

  public async toggleAnnouncementActive(
    actor: CmsUserRecord,
    announcementId: string,
    isActive: boolean,
  ): Promise<CmsAnnouncementRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'announcements:write');
    const db = getFirebaseDb();
    const snap = await getDoc(doc(db, 'cms_announcements', announcementId));
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Pengumuman tidak ditemukan.');
    }
    const data = snap.data() as Record<string, unknown>;
    return this.upsertAnnouncement(actor, {
      id: snap.id,
      title: String(data.title ?? ''),
      body: String(data.body ?? data.message ?? ''),
      severity: ((data.severity ?? data.type) as CmsAnnouncementRecord['severity']) ?? 'info',
      is_active: isActive,
    });
  }

  public async deleteAnnouncement(actor: CmsUserRecord, announcementId: string): Promise<void> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'announcements:write');
    const db = getFirebaseDb();
    await deleteDoc(doc(db, 'cms_announcements', announcementId));
    await this.writeAuditLog(
      actor,
      'ANNOUNCEMENT_DELETE',
      'announcement',
      announcementId,
      `Menghapus pengumuman ${announcementId}`,
    );
  }

  public async listMedia(
    actor: CmsUserRecord,
    options?: { publicOnly?: boolean },
  ): Promise<CmsMediaRecord[]> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'media:upload');
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'cms_media'), orderBy('created_at', 'desc'), limit(100)));

    const rawItems = snap.docs
      .map((d) => {
        const data = d.data() as Partial<CmsMediaRecord>;
        const bucket =
          data.bucket ??
          (data.storage_path?.startsWith('cms-public-media/')
            ? SUPABASE_PUBLIC_MEDIA_BUCKET
            : SUPABASE_MEDIA_BUCKET);
        const isPublic = bucket === SUPABASE_PUBLIC_MEDIA_BUCKET && Boolean(data.public_url);
        return { id: d.id, data, bucket, isPublic };
      })
      .filter((entry) => (!options?.publicOnly ? true : entry.isPublic));

    if (options?.publicOnly) {
      return rawItems.map(({ id, data, bucket }) => ({
        id,
        file_name: data.file_name ?? id,
        storage_path: data.storage_path ?? '',
        signed_url: data.public_url ?? '',
        signed_url_expires_at: '',
        public_url: data.public_url,
        bucket,
        mime_type: data.mime_type ?? 'image/webp',
        size_bytes: Number(data.size_bytes ?? 0),
        uploaded_by: data.uploaded_by ?? '',
        uploaded_by_name: data.uploaded_by_name ?? 'Staf',
        created_at: normalizeAuditLogCreatedAt(data.created_at) || String(data.created_at ?? ''),
      }));
    }

    const pathsToSign = rawItems
      .filter(
        ({ isPublic, data }) =>
          !isPublic &&
          Boolean(data.storage_path) &&
          (!data.signed_url || isSignedUrlExpired(data.signed_url_expires_at ?? '')),
      )
      .map(({ data }) => data.storage_path!)
      .filter(Boolean);

    let batchUrls: Record<string, { signedUrl: string; expiresAt: string }> = {};
    if (pathsToSign.length > 0) {
      try {
        batchUrls = await createSignedMediaUrlsBatch(pathsToSign);
      } catch {
        batchUrls = {};
      }
    }

    return rawItems.map(({ id, data, bucket, isPublic }) => {
      const refreshed = data.storage_path ? batchUrls[data.storage_path] : undefined;
      const signedUrl = isPublic
        ? (data.public_url ?? '')
        : (refreshed?.signedUrl ?? data.signed_url ?? '');
      const expiresAt = isPublic
        ? ''
        : (refreshed?.expiresAt ?? data.signed_url_expires_at ?? '');
      return {
        id,
        file_name: data.file_name ?? id,
        storage_path: data.storage_path ?? '',
        signed_url: signedUrl,
        signed_url_expires_at: expiresAt,
        public_url: data.public_url,
        bucket,
        mime_type: data.mime_type ?? 'image/webp',
        size_bytes: Number(data.size_bytes ?? 0),
        uploaded_by: data.uploaded_by ?? '',
        uploaded_by_name: data.uploaded_by_name ?? 'Staf',
        created_at: normalizeAuditLogCreatedAt(data.created_at) || String(data.created_at ?? ''),
      };
    });
  }

  public async uploadMedia(actor: CmsUserRecord, file: UploadMediaInput): Promise<CmsMediaRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'media:upload');

    const check = validateMediaUploadFile(file);
    if (!check.isValid) {
      throw new CmsAuthError('MEDIA_VALIDATION_ERROR', check.errorMessage ?? 'File media tidak valid.');
    }
    if (!file.file) {
      throw new CmsAuthError('MEDIA_VALIDATION_ERROR', 'Pilih file gambar asli sebelum mengunggah ke Supabase Storage.');
    }

    const magic = await validateImageMagicBytes(file.file);
    if (!magic.valid) {
      throw new CmsAuthError('MEDIA_VALIDATION_ERROR', magic.message);
    }

    const isPublic = file.visibility === 'public';
    const targetBucket = isPublic ? SUPABASE_PUBLIC_MEDIA_BUCKET : SUPABASE_MEDIA_BUCKET;
    let storagePath = '';
    let signedUrl = '';
    let expiresAt = '';
    let publicUrl: string | undefined;

    if (isPublic) {
      const uploaded = await uploadPublicCoverToStorage(
        actor.id,
        file.name,
        magic.detectedMime ?? file.type,
        file.file,
      );
      storagePath = uploaded.storagePath;
      publicUrl = uploaded.publicUrl;
      signedUrl = uploaded.publicUrl;
    } else {
      const uploaded = await uploadPrivateMediaToStorage(
        actor.id,
        file.name,
        magic.detectedMime ?? file.type,
        file.file,
      );
      storagePath = uploaded.storagePath;
      signedUrl = uploaded.signedUrl;
      expiresAt = uploaded.expiresAt;
    }

    const db = getFirebaseDb();
    const id = `media-${Date.now()}`;
    const record: CmsMediaRecord = {
      id,
      file_name: file.name.replace(/[^a-zA-Z0-9._-]/g, '-'),
      storage_path: storagePath,
      signed_url: signedUrl,
      signed_url_expires_at: expiresAt,
      public_url: publicUrl,
      bucket: targetBucket,
      mime_type: magic.detectedMime ?? file.type,
      size_bytes: file.size,
      uploaded_by: actor.id,
      uploaded_by_name: actor.name,
      created_at: new Date().toISOString(),
    };

    try {
      const firestorePayload = stripUndefined({
        id: record.id,
        file_name: record.file_name,
        storage_path: record.storage_path,
        signed_url_expires_at: expiresAt || undefined,
        public_url: publicUrl,
        bucket: targetBucket,
        mime_type: record.mime_type,
        size_bytes: record.size_bytes,
        uploaded_by: record.uploaded_by,
        uploaded_by_name: record.uploaded_by_name,
        created_at: record.created_at,
      });
      await setDoc(doc(db, 'cms_media', id), firestorePayload);
    } catch (error) {
      await cleanupOrphanedMediaUpload(storagePath, actor.id, deletePrivateMediaFromStorage, targetBucket);
      const reason = error instanceof Error ? error.message : 'kesalahan tidak diketahui';
      throw new CmsAuthError(
        'MEDIA_UPLOAD_FAILED',
        `Gagal menyimpan metadata media ke Firestore. Unggahan dibatalkan. (${reason})`,
      );
    }

    await this.writeAuditLog(
      actor,
      'MEDIA_UPLOAD',
      'media',
      id,
      `Mengunggah ${record.file_name} (${Math.round(record.size_bytes / 1024)} KB) ke ${targetBucket}/${storagePath}`,
    );
    return record;
  }

  public async refreshMediaSignedUrl(actor: CmsUserRecord, mediaId: string): Promise<CmsMediaRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'media:upload');
    const db = getFirebaseDb();
    const ref = doc(db, 'cms_media', mediaId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'File media tidak ditemukan di Firestore.');
    }
    const data = snap.data() as CmsMediaRecord;
    const bucket =
      data.bucket ??
      (data.storage_path?.startsWith('cms-public-media/')
        ? SUPABASE_PUBLIC_MEDIA_BUCKET
        : SUPABASE_MEDIA_BUCKET);
    if (bucket === SUPABASE_PUBLIC_MEDIA_BUCKET && data.public_url) {
      return {
        ...data,
        id: snap.id,
        bucket,
        signed_url: data.public_url,
        signed_url_expires_at: '',
      };
    }
    const { signedUrl, expiresAt } = await createSignedMediaUrl(data.storage_path);
    // Token signed URL hanya disimpan di memori sesi klien (tidak ditulis kembali ke Firestore).
    return {
      ...data,
      id: snap.id,
      bucket,
      signed_url: signedUrl,
      signed_url_expires_at: expiresAt,
    };
  }

  public async deleteMedia(actor: CmsUserRecord, mediaId: string): Promise<void> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'media:delete');

    const db = getFirebaseDb();
    const ref = doc(db, 'cms_media', mediaId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'File media tidak ditemukan.');
    }
    const data = snap.data() as CmsMediaRecord;
    if (data.uploaded_by && data.uploaded_by !== actor.id && actor.role !== 'super_admin') {
      throw new CmsAuthError(
        'FORBIDDEN_OWNERSHIP',
        'Akses ditolak: Hanya pemilik file atau Super Admin yang dapat menghapus aset media ini.',
      );
    }
    if (data.storage_path) {
      const bucket =
        data.bucket ??
        (data.storage_path.startsWith('cms-public-media/')
          ? SUPABASE_PUBLIC_MEDIA_BUCKET
          : SUPABASE_MEDIA_BUCKET);
      await deletePrivateMediaFromStorage(
        data.storage_path,
        actor.role === 'super_admin' ? undefined : actor.id,
        bucket,
      );
    }
    await deleteDoc(ref);
    await this.writeAuditLog(actor, 'MEDIA_DELETE', 'media', mediaId, `Menghapus aset media ${data.file_name}`);
  }

  public async getSystemConfig(actor: CmsUserRecord): Promise<CmsSystemConfig> {
    await this.ensureLiveSession(actor);
    const db = getFirebaseDb();
    const snap = await getDoc(doc(db, 'cms_config', 'global'));
    if (!snap.exists()) {
      return {
        id: 'global',
        maintenance_mode: false,
        atwater_max_deviation_percent: 30,
        global_banner_message: 'Operasional sistem normal.',
        updated_at: '',
        updated_by: '',
      };
    }
    return { id: snap.id, ...(snap.data() as Omit<CmsSystemConfig, 'id'>) };
  }

  public async updateSystemConfig(
    actor: CmsUserRecord,
    patch: Partial<Pick<CmsSystemConfig, 'maintenance_mode' | 'atwater_max_deviation_percent' | 'global_banner_message'>>,
  ): Promise<CmsSystemConfig> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'system_config:manage');
    await this.requireRecentLogin();

    const parsedPatch = updateSystemConfigPatchSchema.safeParse(patch);
    if (!parsedPatch.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsedPatch.error));
    }

    const current = await this.getSystemConfig(actor);
    const next: CmsSystemConfig = {
      ...current,
      ...parsedPatch.data,
      id: 'global',
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };

    const db = getFirebaseDb();
    await setDoc(doc(db, 'cms_config', 'global'), next, { merge: true });
    await this.writeAuditLog(
      actor,
      'SYSTEM_CONFIG_UPDATE',
      'config',
      'global',
      `Maintenance: ${next.maintenance_mode}, Atwater Max Dev: ${next.atwater_max_deviation_percent}%`,
    );
    return next;
  }

  public async listAuditLogs(actor: CmsUserRecord): Promise<CmsAuditLogRecord[]> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'audit_logs:read');
    return this.readRecentAuditLogs(200);
  }

  private async readRecentAuditLogs(count: number): Promise<CmsAuditLogRecord[]> {
    const logs = collection(getFirebaseDb(), 'cms_audit_logs');
    // Firestore range filters compare values of the same type. Read both
    // Timestamp and legacy string dates so neither type crowds out the other.
    const [current, legacy] = await Promise.all([
      getDocs(query(logs, where('created_at', '>=', Timestamp.fromMillis(-62135596800000)),
        orderBy('created_at', 'desc'), limit(count))),
      getDocs(query(logs, where('created_at', '>=', ''),
        orderBy('created_at', 'desc'), limit(500))),
    ]);
    const normalized = [...current.docs, ...legacy.docs]
      .map((entry) => mapAuditLogDoc(entry.id, entry.data() as Record<string, unknown>));
    return sortAuditLogsByCreatedAtDesc(normalized).slice(0, count);
  }

  public async changePassword(
    actor: CmsUserRecord,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    await this.ensureLiveSession(actor);
    const parsedNew = newPasswordSchema.safeParse(newPassword);
    if (!parsedNew.success) {
      throw new CmsAuthError('WEAK_PASSWORD', firstZodErrorMessage(parsedNew.error));
    }
    if (currentPassword === newPassword) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.');
    }
    const auth = getFirebaseAuth();
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi tidak valid. Silakan masuk kembali.');
    }
    const providers = Array.isArray(user.providerData) ? user.providerData : [];
    if (providers.length > 0 && !providers.some((p) => p?.providerId === 'password')) {
      throw new CmsAuthError(
        'PASSWORD_PROVIDER_UNAVAILABLE',
        'Akun ini masuk menggunakan Google tanpa kata sandi lokal. Gunakan tautan Reset Kata Sandi di halaman masuk untuk menetapkan kata sandi terlebih dahulu.',
      );
    }

    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, parsedNew.data);
      // Segarkan ID token segera setelah rotasi kata sandi (ASVS 5.0 §7.2.4)
      await user.getIdToken(true);
      this.lastForcedRefreshMs = Date.now();
      await this.writeAuditLog(actor, 'ACCOUNT_PASSWORD_CHANGE', 'user', actor.id, 'Staf memperbarui kata sandi mandiri');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/too-many-requests') {
        throw new CmsAuthError('TOO_MANY_REQUESTS', 'Terlalu banyak percobaan gagal. Silakan tunggu beberapa saat.');
      }
      if (code === 'auth/operation-not-allowed') {
        throw new CmsAuthError(
          'PASSWORD_PROVIDER_UNAVAILABLE',
          'Perubahan kata sandi tidak tersedia untuk metode masuk akun ini. Gunakan tautan Reset Kata Sandi.',
        );
      }
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        throw new CmsAuthError('INVALID_CREDENTIALS', 'Kata sandi saat ini tidak cocok.');
      }
      if (code === 'auth/weak-password') {
        throw new CmsAuthError('WEAK_PASSWORD', 'Kata sandi baru terlalu lemah. Gunakan minimal 8 karakter dengan kombinasi yang kuat.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new CmsAuthError('SESSION_EXPIRED', 'Sesi autentikasi telah usang. Silakan keluar dan masuk kembali sebelum mengubah kata sandi.');
      }
      throw new CmsAuthError('PASSWORD_UPDATE_FAILED', 'Gagal memperbarui kata sandi. Pastikan data benar dan coba kembali.');
    }
  }

  public async sendPasswordReset(email: string): Promise<void> {
    const parsed = passwordResetEmailSchema.safeParse({ email });
    if (!parsed.success) {
      throw new CmsAuthError('VALIDATION_ERROR', firstZodErrorMessage(parsed.error));
    }
    const auth = getFirebaseAuth();
    const actionCodeSettings = buildSafeAuthActionCodeSettings();
    try {
      if (actionCodeSettings) {
        await sendPasswordResetEmail(auth, parsed.data.email, actionCodeSettings);
      } else {
        await sendPasswordResetEmail(auth, parsed.data.email);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/too-many-requests') {
        throw new CmsAuthError('TOO_MANY_REQUESTS', 'Terlalu banyak permintaan reset kata sandi. Silakan tunggu beberapa saat.');
      }
      // Silently succeed for email enumeration protection unless rate-limited
    }
  }
}
