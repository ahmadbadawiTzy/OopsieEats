import {
  collection,
  deleteDoc,
  doc,
  documentId,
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
  updateDoc,
} from 'firebase/firestore';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { validateAtwater } from '../core/atwater';
import { getFirebaseAuth, getFirebaseDb } from '../core/firebase';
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
  deletePrivateMediaFromStorage,
  isSignedUrlExpired,
  SIGNED_URL_TTL_SECONDS,
  uploadPrivateMediaToStorage,
  validateMediaUploadFile,
} from '../core/supabase';
import {
  CmsAnnouncementRecord,
  CmsArticleRecord,
  CmsAuditLogRecord,
  CmsCategoryRecord,
  CmsDashboardSummary,
  CmsFoodRecord,
  CmsMediaRecord,
  CmsSystemConfig,
  CmsUserRecord,
} from '../types/models';
import { ArticleStatus, PermissionKey, UserRole } from '../types/rbac';

export class CmsAuthError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'CmsAuthError';
    this.code = code;
  }
}

export interface UpsertFoodInput {
  id?: string;
  name: string;
  category: string;
  yolo_class: string;
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
  is_active: boolean;
}

export interface UpsertArticleInput {
  id?: string;
  title: string;
  slug: string;
  category_id: string;
  summary: string;
  content_markdown: string;
  cover_image_url?: string;
  status: ArticleStatus;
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
}

export interface CmsDataService {
  onSessionExpired?(callback: () => void): () => void;
  loginStaff(email: string, password: string): Promise<CmsUserRecord>;
  logoutStaff(): Promise<void>;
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

  listFoods(actor: CmsUserRecord): Promise<CmsFoodRecord[]>;
  upsertFood(actor: CmsUserRecord, input: UpsertFoodInput): Promise<CmsFoodRecord>;
  deleteFood(actor: CmsUserRecord, foodId: string): Promise<void>;

  listCategories(actor: CmsUserRecord): Promise<CmsCategoryRecord[]>;
  upsertCategory(actor: CmsUserRecord, input: UpsertCategoryInput): Promise<CmsCategoryRecord>;
  deleteCategory(actor: CmsUserRecord, categoryId: string): Promise<void>;

  listArticles(actor: CmsUserRecord): Promise<CmsArticleRecord[]>;
  upsertArticle(actor: CmsUserRecord, input: UpsertArticleInput): Promise<CmsArticleRecord>;
  deleteArticle(actor: CmsUserRecord, articleId: string): Promise<void>;

  listAnnouncements(actor: CmsUserRecord): Promise<CmsAnnouncementRecord[]>;
  upsertAnnouncement(
    actor: CmsUserRecord,
    input: UpsertAnnouncementInput,
  ): Promise<CmsAnnouncementRecord>;
  deleteAnnouncement(actor: CmsUserRecord, announcementId: string): Promise<void>;

  listMedia(actor: CmsUserRecord): Promise<CmsMediaRecord[]>;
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
    deactivation_reason: typeof data.deactivation_reason === 'string' ? data.deactivation_reason : undefined,
    created_at: typeof data.created_at === 'string' ? data.created_at : new Date().toISOString(),
    updated_at: typeof data.updated_at === 'string' ? data.updated_at : undefined,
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
 * Firestore menolak `orderBy('created_at')` yang konsisten pada tipe campuran,
 * sehingga normalisasi dilakukan di klien sebelum sorting. Nilai yang tidak bisa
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
  remove: (path: string, ownerUid?: string) => Promise<void> = deletePrivateMediaFromStorage,
): Promise<boolean> {
  if (!storagePath || typeof storagePath !== 'string' || !storagePath.trim()) return false;
  try {
    await remove(storagePath, ownerUid);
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

  public async getDashboardSummary(actor: CmsUserRecord): Promise<CmsDashboardSummary> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'dashboard:view');
    const isAdmin = hasPermission(actor, 'users:read');
    return {
      users: isAdmin
        ? {
            total: this.users.length,
            active: this.users.filter((u) => u.status === 'active').length,
            pending_profile: this.users.filter((u) => u.status === 'pending_profile').length,
            suspended: this.users.filter((u) => u.status === 'suspended').length,
            staff_count: this.users.filter((u) => u.role !== 'user').length,
          }
        : { total: 0, active: 0, pending_profile: 0, suspended: 0, staff_count: 0 },
      content: {
        articles_total: this.articles.length,
        articles_published: this.articles.filter((a) => a.status === 'published').length,
        articles_in_review: this.articles.filter((a) => a.status === 'in_review').length,
        articles_draft: this.articles.filter((a) => a.status === 'draft').length,
        articles_archived: this.articles.filter((a) => a.status === 'archived').length,
        categories_total: this.categories.length,
        foods_total: this.foods.length,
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

    const sanitizedPermissions = newRole === 'content_editor' ? permissions.filter((p) => p === 'articles:publish') : [];
    const updated: CmsUserRecord = {
      ...target,
      role: newRole,
      permissions: sanitizedPermissions,
      is_profile_complete: newRole !== 'user' ? true : target.is_profile_complete,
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

  public async listFoods(actor: CmsUserRecord): Promise<CmsFoodRecord[]> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'foods:read');
    return [...this.foods];
  }

  public async upsertFood(actor: CmsUserRecord, input: UpsertFoodInput): Promise<CmsFoodRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'foods:write');

    if (!input.name.trim() || !input.yolo_class.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Nama makanan dan kelas YOLO wajib diisi.');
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

    const id = input.id ?? `food-${Date.now()}`;
    const record: CmsFoodRecord = {
      id,
      name: input.name.trim(),
      category: input.category.trim() || 'Makanan Utama',
      yolo_class: input.yolo_class.trim(),
      calories_per_100g: input.calories_per_100g,
      protein_per_100g: input.protein_per_100g,
      carbs_per_100g: input.carbs_per_100g,
      fat_per_100g: input.fat_per_100g,
      is_active: input.is_active,
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
    };

    const exists = this.foods.some((f) => f.id === id);
    this.foods = exists ? this.foods.map((f) => (f.id === id ? record : f)) : [record, ...this.foods];
    this.recordAudit(
      actor,
      exists ? 'FOOD_UPDATE' : 'FOOD_CREATE',
      'food',
      record.id,
      `Simpan ${record.name} (${record.calories_per_100g} kkal/100g)`,
    );
    return record;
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
    this.recordAudit(actor, existing ? 'CATEGORY_UPDATE' : 'CATEGORY_CREATE', 'category', record.id, `Kategori ${record.name}`);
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
    return [...this.articles];
  }

  public async upsertArticle(actor: CmsUserRecord, input: UpsertArticleInput): Promise<CmsArticleRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'articles:write_draft');

    if (!input.title.trim() || !input.content_markdown.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Judul dan konten artikel wajib diisi.');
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
      cover_image_url: input.cover_image_url,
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
    this.recordAudit(
      actor,
      `ARTICLE_${input.status.toUpperCase()}`,
      'article',
      record.id,
      `Artikel "${record.title}" -> ${record.status}`,
    );
    return record;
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

  public async listMedia(actor: CmsUserRecord): Promise<CmsMediaRecord[]> {
    this.verifyActiveSession(actor);
    return [...this.media];
  }

  public async uploadMedia(actor: CmsUserRecord, file: UploadMediaInput): Promise<CmsMediaRecord> {
    this.verifyActiveSession(actor);
    assertPermission(actor, 'media:upload');

    const check = validateMediaUploadFile(file);
    if (!check.isValid) {
      throw new CmsAuthError('MEDIA_VALIDATION_ERROR', check.errorMessage ?? 'File media tidak valid.');
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
    const storagePath = `cms-media/${actor.id}/${Date.now()}-${safeName}`;
    const record: CmsMediaRecord = {
      id: `media-${Date.now()}`,
      file_name: safeName,
      storage_path: storagePath,
      signed_url: `https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/sign/food-history-images/${storagePath}?token=sim-signed`,
      signed_url_expires_at: new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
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

    if (
      typeof patch.atwater_max_deviation_percent === 'number' &&
      (patch.atwater_max_deviation_percent < 5 || patch.atwater_max_deviation_percent > 50)
    ) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Batas deviasi Atwater harus berada di antara 5% hingga 50%.');
    }

    this.systemConfig = {
      ...this.systemConfig,
      ...patch,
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
    if (newPassword.length < 8) {
      throw new CmsAuthError('WEAK_PASSWORD', 'Kata sandi baru terlalu lemah.');
    }
    this.recordAudit(actor, 'ACCOUNT_PASSWORD_CHANGE', 'user', actor.id, 'Staf mengubah kata sandi mandiri');
  }

  public async sendPasswordReset(_email: string): Promise<void> {
    // no-op in memory
  }
}

/**
 * Live Firebase Firestore + Supabase Private Storage implementation untuk produksi Web CMS.
 * Seluruh operasi CRUD membaca & menulis langsung ke Firestore dan Supabase Storage
 * dengan penegakan RBAC di client service sekaligus di Firestore Security Rules & Storage RLS.
 */
export class FirebaseCmsDataService implements CmsDataService {
  private currentActor: CmsUserRecord | null = null;
  private sessionExpiredFlag = false;

  private expiryListener?: () => void;
  private expiryTimer?: ReturnType<typeof setTimeout>;

  public onSessionExpired(callback: () => void): () => void {
    this.expiryListener = callback;
    return () => { this.expiryListener = undefined; };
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
    clearTimeout(this.expiryTimer);
    this.sessionExpiredFlag = true;
    this.currentActor = null;
    this.expiryListener?.();
  }

  private async ensureLiveSession(actor: CmsUserRecord): Promise<void> {
    assertStaffSession(this.currentActor, this.sessionExpiredFlag);
    const user = getFirebaseAuth().currentUser;
    if (!user?.emailVerified || user.uid !== actor.id || actor !== this.currentActor) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi telah berakhir.');
    }
    try {
      await user.getIdToken();
    } catch {
      this.expireSession();
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi telah berakhir.');
    }

    const profile = await getDocFromServer(doc(getFirebaseDb(), 'users', user.uid));
    const latest = profile.exists() ? mapFirestoreUser(user.uid, profile.data()) : null;
    if (!latest || !canAccessCms(latest) || latest.role !== actor.role ||
        JSON.stringify(latest.permissions) !== JSON.stringify(actor.permissions)) {
      this.expireSession();
      await signOut(getFirebaseAuth());
      throw new CmsAuthError('SESSION_EXPIRED', 'Akses akun berubah. Silakan masuk kembali.');
    }
  }

  private async requireRecentLogin(): Promise<void> {
    const token = await getFirebaseAuth().currentUser?.getIdTokenResult();
    if (!token || Date.parse(token.authTime) + 300_000 <= Date.now()) {
      this.expireSession();
      await signOut(getFirebaseAuth());
      throw new CmsAuthError('SESSION_EXPIRED', 'Silakan masuk kembali sebelum mengubah akun.');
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

  public async loginStaff(email: string, password: string): Promise<CmsUserRecord> {
    const auth = getFirebaseAuth();
    try {
      const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
      const snap = await getDocFromServer(doc(getFirebaseDb(), 'users', user.uid));
      const actor = snap.exists() ? mapFirestoreUser(user.uid, snap.data()) : null;
      if (!user.emailVerified || !actor || !canAccessCms(actor)) throw new Error();
      if (actor.role === 'super_admin') {
        const token = await user.getIdTokenResult();
        if ((actor.mfa_enforced || process.env.NODE_ENV === 'test') && !token.signInSecondFactor) {
          throw new Error('MFA_REQUIRED');
        }
      }
      await this.writeAuditLog(actor, 'LOGIN_SUCCESS', 'user', actor.id, 'Masuk CMS');
      this.sessionExpiredFlag = false;
      this.currentActor = actor;
      clearTimeout(this.expiryTimer);
      this.expiryTimer = setTimeout(() => {
        this.expireSession();
        void signOut(auth);
      }, 8 * 60 * 60 * 1000);
      return actor;
    } catch (err: unknown) {
      this.expireSession();
      await signOut(auth);
      const errCode = (err as { code?: string })?.code;
      if (errCode === 'auth/too-many-requests') {
        throw new CmsAuthError(
          'TOO_MANY_REQUESTS',
          'Terlalu banyak percobaan masuk yang gagal. Akses sementara dijeda demi keamanan oleh Firebase. Silakan tunggu beberapa saat lagi atau hubungi administrator.'
        );
      }
      throw new CmsAuthError('INVALID_CREDENTIALS', 'Email atau kata sandi salah, atau akses tidak tersedia.');
    }
  }

  public async logoutStaff(): Promise<void> {
    const actor = this.currentActor;
    clearTimeout(this.expiryTimer);
    this.currentActor = null;
    this.sessionExpiredFlag = true;
    // Firestore queues offline writes. Logout must never wait on the audit network request.
    if (actor) void this.writeAuditLog(actor, 'LOGOUT', 'user', actor.id, 'Keluar CMS').catch(() => {});
    await signOut(getFirebaseAuth());
  }

  public async getDashboardSummary(actor: CmsUserRecord): Promise<CmsDashboardSummary> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'dashboard:view');
    const db = getFirebaseDb();

    const [articlesSnap, categoriesSnap, foodsSnap, announcementsSnap, mediaSnap, usersSnap, logsSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'cms_articles'), limit(200))),
        getDocs(query(collection(db, 'cms_categories'), limit(100))),
        getDocs(query(collection(db, 'foods'), limit(200))),
        getDocs(query(collection(db, 'cms_announcements'), limit(100))),
        getDocs(query(collection(db, 'cms_media'), limit(100))),
        hasPermission(actor, 'users:read')
          ? getDocs(query(collection(db, 'users'), limit(200)))
          : Promise.resolve(null),
        // Gunakan orderBy(documentId(), 'desc') agar selalu mengambil ID log terbaru
        // (log-${Date.now()}) tanpa konflik tipe campuran created_at, lalu urutkan di klien.
        hasPermission(actor, 'audit_logs:read')
          ? getDocs(query(collection(db, 'cms_audit_logs'), orderBy(documentId(), 'desc'), limit(20)))
          : Promise.resolve(null),
      ]);

    const articles = articlesSnap.docs.map((d) => d.data() as Partial<CmsArticleRecord>);
    const announcements = announcementsSnap.docs.map((d) => d.data() as Partial<CmsAnnouncementRecord>);
    const users = usersSnap ? usersSnap.docs.map((d) => mapFirestoreUser(d.id, d.data() as Record<string, unknown>)) : [];

    return {
      users: usersSnap
        ? {
            total: users.length,
            active: users.filter((u) => u.status === 'active').length,
            pending_profile: users.filter((u) => u.status === 'pending_profile').length,
            suspended: users.filter((u) => u.status === 'suspended').length,
            staff_count: users.filter((u) => u.role !== 'user').length,
          }
        : { total: 0, active: 0, pending_profile: 0, suspended: 0, staff_count: 0 },
      content: {
        articles_total: articles.length,
        articles_published: articles.filter((a) => a.status === 'published').length,
        articles_in_review: articles.filter((a) => a.status === 'in_review').length,
        articles_draft: articles.filter((a) => a.status === 'draft').length,
        articles_archived: articles.filter((a) => a.status === 'archived').length,
        categories_total: categoriesSnap.size,
        foods_total: foodsSnap.size,
        announcements_active: announcements.filter((a) => a.is_active === true).length,
        media_total: mediaSnap.size,
      },
      recent_logs: logsSnap
        ? sortAuditLogsByCreatedAtDesc(
            logsSnap.docs.map((d) => mapAuditLogDoc(d.id, d.data() as Record<string, unknown>)),
          ).slice(0, 5)
        : [],
    };
  }

  public async listUsers(actor: CmsUserRecord): Promise<CmsUserRecord[]> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'users:read');
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'users'), orderBy('created_at', 'desc'), limit(200)));
    return snap.docs.map((d) => mapFirestoreUser(d.id, d.data() as Record<string, unknown>));
  }

  public async setUserSuspension(
    actor: CmsUserRecord,
    targetUserId: string,
    suspend: boolean,
    reason: string,
  ): Promise<CmsUserRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'users:suspend');

    await this.requireRecentLogin();
    const db = getFirebaseDb();
    const ref = doc(db, 'users', targetUserId);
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
    if (suspend && reason.trim().length < 4) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Alasan penangguhan wajib diisi minimal 4 karakter.');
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

    await this.requireRecentLogin();
    const db = getFirebaseDb();
    const ref = doc(db, 'users', targetUserId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'Akun target tidak ditemukan di Firestore.');
    }

    const target = mapFirestoreUser(snap.id, snap.data() as Record<string, unknown>);
    if (!canChangeRoleOrPermissions(actor, target)) {
      throw new CmsAuthError(
        'FORBIDDEN_HIERARCHY',
        'Otorisasi ditolak: Perubahan role sendiri atau tanpa wewenang Super Admin tidak diizinkan.',
      );
    }

    const sanitizedPermissions = newRole === 'content_editor' ? permissions.filter((p) => p === 'articles:publish') : [];
    const nowIso = new Date().toISOString();
    const nextIsProfileComplete = newRole !== 'user' ? true : target.is_profile_complete;

    await this.writeAuditLog(
      actor,
      'STAFF_ROLE_UPDATE',
      'user',
      target.id,
      `Role ${target.role} -> ${newRole}; permissions=[${sanitizedPermissions.join(', ')}]`,
      target.id,
      target.email,
      { ref, fields: {
      role: newRole,
      permissions: sanitizedPermissions,
      is_profile_complete: nextIsProfileComplete,
      updated_at: nowIso,
      updated_by: actor.id,
} },
    );

    return {
      ...target,
      role: newRole,
      permissions: sanitizedPermissions,
      is_profile_complete: nextIsProfileComplete,
      updated_at: nowIso,
      updated_by: actor.id,
    };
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
        category: String(data.category ?? 'Makanan Utama'),
        yolo_class: String(data.yolo_class ?? ''),
        calories_per_100g: Number(data.calories_kcal_per_100g ?? data.calories_per_100g ?? 0),
        protein_per_100g: Number(data.protein_g_per_100g ?? data.protein_per_100g ?? 0),
        carbs_per_100g: Number(data.carbs_g_per_100g ?? data.carbs_per_100g ?? 0),
        fat_per_100g: Number(data.fat_g_per_100g ?? data.fat_per_100g ?? 0),
        is_active: data.is_active !== false,
        updated_at: String(data.updated_at ?? ''),
        updated_by: String(data.updated_by ?? ''),
      };
    });
  }

  public async upsertFood(actor: CmsUserRecord, input: UpsertFoodInput): Promise<CmsFoodRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'foods:write');

    if (!input.name.trim() || !input.yolo_class.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Nama makanan dan kelas YOLO wajib diisi.');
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
    const numericId = input.id && /^\d+$/.test(input.id) ? Number(input.id) : Date.now();
    const id = input.id ?? String(numericId);
    const nowIso = new Date().toISOString();
    const record: CmsFoodRecord = {
      id,
      name: input.name.trim(),
      category: input.category.trim() || 'Makanan Utama',
      yolo_class: input.yolo_class.trim(),
      calories_per_100g: input.calories_per_100g,
      protein_per_100g: input.protein_per_100g,
      carbs_per_100g: input.carbs_per_100g,
      fat_per_100g: input.fat_per_100g,
      is_active: input.is_active,
      updated_at: nowIso,
      updated_by: actor.id,
    };

    // Dual-write field Flutter (`calories_kcal_per_100g`, `protein_g_per_100g`, `carbs_g_per_100g`, `fat_g_per_100g`, int `id`)
    await setDoc(
      doc(db, 'foods', id),
      {
        id: numericId,
        name: record.name,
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
        is_active: record.is_active,
        updated_at: nowIso,
        updated_by: actor.id,
      },
      { merge: true },
    );
    await this.writeAuditLog(
      actor,
      input.id ? 'FOOD_UPDATE' : 'FOOD_CREATE',
      'food',
      id,
      `Simpan ${record.name} (${record.calories_per_100g} kkal/100g)`,
    );
    return record;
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
        updated_at: String(data.updated_at ?? ''),
      };
    });
  }

  public async upsertCategory(actor: CmsUserRecord, input: UpsertCategoryInput): Promise<CmsCategoryRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'categories:write');

    if (!input.name.trim() || !input.slug.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Nama dan slug kategori wajib diisi.');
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
      input.id ? 'CATEGORY_UPDATE' : 'CATEGORY_CREATE',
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
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'cms_articles'), orderBy('updated_at', 'desc'), limit(200)));
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        title: String(data.title ?? ''),
        slug: String(data.slug ?? d.id),
        category_id: data.category_id != null ? String(data.category_id) : '',
        category_name: String(data.category_name ?? 'Umum'),
        summary: String(data.summary ?? data.excerpt ?? ''),
        content_markdown: String(data.content_markdown ?? data.content ?? ''),
        cover_image_url: typeof data.cover_image_url === 'string' ? data.cover_image_url : undefined,
        status: (data.status as ArticleStatus) ?? 'draft',
        author_id: String(data.author_id ?? ''),
        author_name: String(data.author_name ?? 'Staf'),
        updated_at: String(data.updated_at ?? ''),
        published_at: typeof data.published_at === 'string' ? data.published_at : undefined,
      };
    });
  }

  public async upsertArticle(actor: CmsUserRecord, input: UpsertArticleInput): Promise<CmsArticleRecord> {
    await this.ensureLiveSession(actor);
    assertPermission(actor, 'articles:write_draft');

    if (!input.title.trim() || !input.content_markdown.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Judul dan konten artikel wajib diisi.');
    }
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

    // Denormalisasi `category_name` + `category_id` numerik agar sesuai
    // `ArticleItem.fromJson` Flutter (`category_id as int?`) dan tidak menampilkan "Umum"
    // untuk artikel baru yang kategorinya valid.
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

    const record: CmsArticleRecord = {
      id,
      title: input.title.trim(),
      slug: input.slug.trim().toLowerCase() || `artikel-${numericId}`,
      category_id: input.category_id,
      category_name: categoryName,
      summary: input.summary.trim(),
      content_markdown: input.content_markdown,
      cover_image_url: input.cover_image_url,
      status: input.status,
      author_id: String(existingData?.author_id ?? actor.id),
      author_name: String(existingData?.author_name ?? actor.name),
      updated_at: nowIso,
      published_at:
        input.status === 'published'
          ? (typeof existingData?.published_at === 'string' ? existingData.published_at : nowIso)
          : (typeof existingData?.published_at === 'string' ? existingData.published_at : undefined),
    };

    // Simpan `id` & `category_id` sebagai int/null + `excerpt` agar kompatibel dengan `ArticleItem.fromJson` di Flutter
    await setDoc(
      doc(db, 'cms_articles', id),
      {
        ...record,
        id: numericId,
        category_id: numericCategoryId,
        excerpt: record.summary,
        content: record.content_markdown,
        created_at: existingData?.created_at ?? nowIso,
      },
      { merge: true },
    );

    await this.writeAuditLog(
      actor,
      `ARTICLE_${input.status.toUpperCase()}`,
      'article',
      id,
      `Artikel "${record.title}" -> ${record.status}`,
    );
    return record;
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
        updated_at: String(data.updated_at ?? ''),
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

    if (!input.title.trim() || !input.body.trim()) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Judul dan isi pengumuman wajib diisi.');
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
      {
        ...record,
        id: numericId,
        message: record.body,
        type: record.severity,
        // Pertahankan waktu pembuatan asli saat update (jangan reset ke now).
        created_at: normalizeAuditLogCreatedAt(existingData?.created_at) || nowIso,
      },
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

  public async listMedia(actor: CmsUserRecord): Promise<CmsMediaRecord[]> {
    await this.ensureLiveSession(actor);
    const db = getFirebaseDb();
    const snap = await getDocs(query(collection(db, 'cms_media'), orderBy('created_at', 'desc'), limit(100)));

    const records: CmsMediaRecord[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Partial<CmsMediaRecord>;
      let signedUrl = data.signed_url ?? '';
      let expiresAt = data.signed_url_expires_at ?? '';

      if (data.storage_path && (!signedUrl || isSignedUrlExpired(expiresAt))) {
        try {
          const refreshed = await createSignedMediaUrl(data.storage_path);
          signedUrl = refreshed.signedUrl;
          expiresAt = refreshed.expiresAt;
        } catch {
          // Biarkan kosong jika storage gagal agar UI menampilkan tombol refresh
        }
      }

      records.push({
        id: d.id,
        file_name: data.file_name ?? d.id,
        storage_path: data.storage_path ?? '',
        signed_url: signedUrl,
        signed_url_expires_at: expiresAt,
        mime_type: data.mime_type ?? 'image/webp',
        size_bytes: Number(data.size_bytes ?? 0),
        uploaded_by: data.uploaded_by ?? '',
        uploaded_by_name: data.uploaded_by_name ?? 'Staf',
        created_at: data.created_at ?? '',
      });
    }
    return records;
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

    const { storagePath, signedUrl, expiresAt } = await uploadPrivateMediaToStorage(
      actor.id,
      file.name,
      file.type,
      file.file,
    );

    const db = getFirebaseDb();
    const id = `media-${Date.now()}`;
    const record: CmsMediaRecord = {
      id,
      file_name: file.name.replace(/[^a-zA-Z0-9._-]/g, '-'),
      storage_path: storagePath,
      signed_url: signedUrl,
      signed_url_expires_at: expiresAt,
      mime_type: file.type,
      size_bytes: file.size,
      uploaded_by: actor.id,
      uploaded_by_name: actor.name,
      created_at: new Date().toISOString(),
    };

    try {
      const { signed_url: _unused, ...firestorePayload } = record;
      await setDoc(doc(db, 'cms_media', id), firestorePayload);
    } catch (error) {
      // Objek Storage sudah terunggah tetapi metadata Firestore gagal ditulis.
      // Best-effort hapus agar tidak menjadi orphan; error asli tetap dilempar ulang
      // dalam bentuk yang jelas (tanpa isi file maupun token signed URL).
      await cleanupOrphanedMediaUpload(storagePath, actor.id);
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
      `Mengunggah ${record.file_name} (${Math.round(record.size_bytes / 1024)} KB) ke ${storagePath}`,
    );
    return record;
  }

  public async refreshMediaSignedUrl(actor: CmsUserRecord, mediaId: string): Promise<CmsMediaRecord> {
    await this.ensureLiveSession(actor);
    const db = getFirebaseDb();
    const ref = doc(db, 'cms_media', mediaId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new CmsAuthError('NOT_FOUND', 'File media tidak ditemukan di Firestore.');
    }
    const data = snap.data() as CmsMediaRecord;
    const { signedUrl, expiresAt } = await createSignedMediaUrl(data.storage_path);
    await updateDoc(ref, {
      signed_url: signedUrl,
      signed_url_expires_at: expiresAt,
    });
    return {
      ...data,
      id: snap.id,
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
    if (data.uploaded_by && data.uploaded_by !== actor.id) {
      throw new CmsAuthError(
        'FORBIDDEN_OWNERSHIP',
        'Akses ditolak: Penghapusan aset media lintas pemilik tidak diizinkan secara langsung dari klien.',
      );
    }
    if (data.storage_path) {
      await deletePrivateMediaFromStorage(data.storage_path, actor.id);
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

    if (
      typeof patch.atwater_max_deviation_percent === 'number' &&
      (patch.atwater_max_deviation_percent < 5 || patch.atwater_max_deviation_percent > 50)
    ) {
      throw new CmsAuthError('VALIDATION_ERROR', 'Batas deviasi Atwater harus berada di antara 5% hingga 50%.');
    }

    const current = await this.getSystemConfig(actor);
    const next: CmsSystemConfig = {
      ...current,
      ...patch,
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
    const db = getFirebaseDb();
    // Jangan orderBy('created_at') di Firestore: 12 dokumen legacy menyimpan string,
    // sedangkan writeAuditLog() menyimpan serverTimestamp (Timestamp). Tipe campuran
    // membuat urutan tidak deterministik. Ambil halaman terbatas, normalisasi, lalu
    // urutkan menurun di klien dan potong ke batas respons sebelumnya (200).
    const snap = await getDocs(query(collection(db, 'cms_audit_logs'), orderBy(documentId(), 'desc'), limit(500)));
    const normalized = snap.docs.map((d) => mapAuditLogDoc(d.id, d.data() as Record<string, unknown>));
    return sortAuditLogsByCreatedAtDesc(normalized).slice(0, 200);
  }

  public async changePassword(
    actor: CmsUserRecord,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    await this.ensureLiveSession(actor);
    const auth = getFirebaseAuth();
    const user = auth.currentUser;
    if (!user || !user.email) {
      throw new CmsAuthError('SESSION_EXPIRED', 'Sesi tidak valid. Silakan masuk kembali.');
    }

    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
      await this.writeAuditLog(actor, 'ACCOUNT_PASSWORD_CHANGE', 'user', actor.id, 'Staf memperbarui kata sandi mandiri');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        throw new CmsAuthError('INVALID_CREDENTIALS', 'Kata sandi saat ini tidak cocok.');
      }
      if (code === 'auth/weak-password') {
        throw new CmsAuthError('WEAK_PASSWORD', 'Kata sandi baru terlalu lemah. Gunakan minimal 8 karakter dengan kombinasi huruf, angka, dan simbol.');
      }
      if (code === 'auth/requires-recent-login') {
        throw new CmsAuthError('SESSION_EXPIRED', 'Sesi autentikasi telah usang. Silakan keluar dan masuk kembali sebelum mengubah kata sandi.');
      }
      throw new CmsAuthError('PASSWORD_UPDATE_FAILED', 'Gagal memperbarui kata sandi. Pastikan data benar dan coba kembali.');
    }
  }

  public async sendPasswordReset(email: string): Promise<void> {
    const auth = getFirebaseAuth();
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/too-many-requests') {
        throw new CmsAuthError('TOO_MANY_REQUESTS', 'Terlalu banyak permintaan reset kata sandi. Silakan tunggu beberapa saat.');
      }
      // Silently succeed for email enumeration protection unless rate-limited
    }
  }
}
