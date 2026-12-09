import { AccountStatus, ArticleStatus, PermissionKey, UserRole } from './rbac';

export interface CmsUserRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: AccountStatus;
  is_active: boolean;
  is_profile_complete: boolean;
  permissions: PermissionKey[];
  photo_url?: string;
  photo_path?: string;
  mfa_enforced?: boolean;
  deactivation_reason?: string;
  created_at: string;
  updated_at?: string;
  updated_by?: string;
}

export interface CmsFoodRecord {
  id: string;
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
  has_nutrition_data?: boolean;
  deactivation_reason?: string;
  is_active: boolean;
  created_at?: string;
  updated_at: string;
  updated_by: string;
}

export interface CmsArticleRecord {
  id: string;
  title: string;
  slug: string;
  category_id: string;
  category_name: string;
  summary: string;
  content_markdown: string;
  structured_content?: string;
  cover_image_url?: string;
  status: ArticleStatus;
  author_id: string;
  author_name: string;
  updated_at: string;
  published_at?: string;
}

export interface CmsCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  article_count: number;
  updated_at: string;
}

export interface CmsAnnouncementRecord {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'urgent';
  is_active: boolean;
  updated_at: string;
  updated_by: string;
}

export interface CmsMediaRecord {
  id: string;
  file_name: string;
  storage_path: string;
  signed_url: string;
  signed_url_expires_at: string;
  public_url?: string;
  bucket?: 'food-history-images' | 'cms-public-media';
  mime_type: string;
  size_bytes: number;
  uploaded_by: string;
  uploaded_by_name: string;
  created_at: string;
}

/**
 * Selaras dengan whitelist `isValidAuditLog` di `firestore.rules`:
 * keys: id, user_id, user_email, performed_by, actor_role, action, entity_type, entity_id, details, created_at
 */
export interface CmsAuditLogRecord {
  id: string;
  action: string;
  entity_type: 'user' | 'food' | 'article' | 'category' | 'announcement' | 'media' | 'config';
  entity_id: string;
  user_id?: string;
  user_email?: string;
  performed_by: string;
  actor_role?: UserRole;
  details: string;
  created_at: string;
}

export interface CmsSystemConfig {
  id: string;
  maintenance_mode: boolean;
  atwater_max_deviation_percent: number;
  global_banner_message: string;
  updated_at: string;
  updated_by: string;
}

export interface MfaFactorHint {
  uid: string;
  factorId: string;
  displayName?: string;
}

export interface MfaChallengeInfo {
  hints: MfaFactorHint[];
}

export interface TotpEnrollmentDraft {
  secretKey: string;
  otpauthUrl: string;
  accountName: string;
}

export interface CmsSessionInfo {
  mode: 'firebase' | 'in_memory';
  authTimeIso?: string;
  expiresAtIso?: string;
  tokenExpiresAtIso?: string;
  remainingMinutes?: number;
  idleTimeoutMinutes?: number;
  emailVerified: boolean;
  mfaSupported: boolean;
  mfaEnforced?: boolean;
  mfaEnrolledFactors?: MfaFactorHint[];
  appCheckEnabled?: boolean;
  persistenceMode: 'session' | 'memory';
}

export interface CmsDashboardSummary {
  users: {
    total: number;
    active: number;
    pending_profile: number;
    suspended: number;
    staff_count: number;
    capped?: boolean;
  };
  content: {
    articles_total: number;
    articles_published: number;
    articles_in_review: number;
    articles_draft: number;
    articles_archived: number;
    categories_total: number;
    foods_total: number;
    foods_active?: number;
    foods_unmapped_yolo?: number;
    foods_high_deviation?: number;
    announcements_active: number;
    media_total: number;
  };
  recent_logs: CmsAuditLogRecord[];
}
