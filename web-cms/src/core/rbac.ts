import { AccountStatus, ArticleStatus, PermissionKey, RbacSubject, UserRole } from '../types/rbac';

const ROLE_BASE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  user: [],
  staff: ['cms:access', 'dashboard:view', 'foods:read', 'foods:write'],
  content_editor: [
    'cms:access',
    'dashboard:view',
    'foods:read',
    'categories:write',
    'articles:write_draft',
    'articles:submit_review',
    'media:upload',
  ],
  admin: [
    'cms:access',
    'dashboard:view',
    'users:read',
    'users:suspend',
    'foods:read',
    'foods:write',
    'foods:delete',
    'categories:write',
    'articles:write_draft',
    'articles:submit_review',
    'articles:publish',
    'articles:archive',
    'articles:delete',
    'announcements:write',
    'media:upload',
    'media:delete',
    'audit_logs:read',
  ],
  super_admin: [
    'cms:access',
    'dashboard:view',
    'users:read',
    'users:suspend',
    'users:profile_photo.read',
    'foods:read',
    'foods:write',
    'foods:delete',
    'categories:write',
    'articles:write_draft',
    'articles:submit_review',
    'articles:publish',
    'articles:archive',
    'articles:delete',
    'announcements:write',
    'media:upload',
    'media:delete',
    'staff:manage',
    'permissions:manage',
    'system_config:manage',
    'audit_logs:read',
  ],
};

export function getRoleBasePermissions(role: UserRole): PermissionKey[] {
  return [...(ROLE_BASE_PERMISSIONS[role] ?? [])];
}

export const ALL_STAFF_ROLES: UserRole[] = ['super_admin', 'admin', 'content_editor', 'staff'];

export interface RawUserDoc {
  role?: string;
  status?: string;
  is_active?: boolean;
  is_profile_complete?: boolean;
  age?: number;
  weight?: number;
  height?: number;
  profile?: {
    age?: number;
    weight_kg?: number;
    height_cm?: number;
  };
  permissions?: string[];
}

export function isProfileCompleteFromDoc(doc: RawUserDoc): boolean {
  if (typeof doc.is_profile_complete === 'boolean') {
    return doc.is_profile_complete;
  }
  const p = doc.profile;
  if (p && typeof p === 'object') {
    return (
      typeof p.age === 'number' &&
      p.age > 0 &&
      typeof p.weight_kg === 'number' &&
      p.weight_kg > 0 &&
      typeof p.height_cm === 'number' &&
      p.height_cm > 0
    );
  }
  return (
    typeof doc.age === 'number' &&
    doc.age > 0 &&
    typeof doc.weight === 'number' &&
    doc.weight > 0 &&
    typeof doc.height === 'number' &&
    doc.height > 0
  );
}

/**
 * Backward-compatible account status resolution for existing Firestore user documents.
 */
export function resolveAccountStatus(doc: RawUserDoc): AccountStatus {
  if (doc.status === 'deleted') {
    return 'deleted';
  }
  if (ALL_STAFF_ROLES.includes(normalizeUserRole(doc.role)) &&
      (doc.status !== 'active' || doc.is_active !== true)) {
    return 'suspended';
  }
  if (doc.is_active === false || doc.status === 'suspended') {
    return 'suspended';
  }
  if (doc.status === 'pending_profile' || doc.status === 'active') {
    return doc.status;
  }
  const role = normalizeUserRole(doc.role);
  if (role === 'user' && !isProfileCompleteFromDoc(doc)) {
    return 'pending_profile';
  }
  return 'active';
}

export function normalizeUserRole(rawRole?: string): UserRole {
  if (rawRole === 'super_admin' || rawRole === 'admin' || rawRole === 'content_editor' || rawRole === 'staff') {
    return rawRole;
  }
  return 'user';
}

export function isActiveAccount(subject: Pick<RbacSubject, 'status' | 'is_active'>): boolean {
  if (!subject.is_active) {
    return false;
  }
  return subject.status === 'active' || subject.status === 'pending_profile';
}

export function canAccessCms(
  subject: (Pick<RbacSubject, 'role' | 'status' | 'is_active'> & { id?: string }) | null | undefined,
): boolean {
  if (!subject) {
    return false;
  }
  if (!isActiveAccount(subject)) {
    return false;
  }
  return subject.status === 'active' && ALL_STAFF_ROLES.includes(subject.role);
}

export function getEffectivePermissions(subject: RbacSubject | null | undefined): Set<PermissionKey> {
  if (!subject || !canAccessCms(subject)) {
    return new Set();
  }
  const base = new Set<PermissionKey>(ROLE_BASE_PERMISSIONS[subject.role] ?? []);
  if (subject.role === 'content_editor' && Array.isArray(subject.permissions)) {
    if (subject.permissions.includes('articles:publish')) {
      base.add('articles:publish');
    }
  }
  if (subject.role === 'admin' && Array.isArray(subject.permissions)) {
    if (subject.permissions.includes('users:profile_photo.read')) {
      base.add('users:profile_photo.read');
    }
  }
  if (subject.role === 'super_admin') {
    for (const p of ROLE_BASE_PERMISSIONS.super_admin) {
      base.add(p);
    }
  }
  return base;
}

export function hasPermission(subject: RbacSubject | null | undefined, permission: PermissionKey): boolean {
  return getEffectivePermissions(subject).has(permission);
}

/**
 * Enforces strict hierarchy:
 * - super_admin can manage any user/staff (except self-suspension/demotion guard handled separately).
 * - admin can ONLY manage consumer accounts (`target.role === 'user'`).
 * - content_editor & user cannot manage any user accounts.
 */
export function canManageTargetUser(
  actor: RbacSubject | null | undefined,
  target: Pick<RbacSubject, 'id' | 'role'>,
): boolean {
  if (!actor || !canAccessCms(actor)) {
    return false;
  }
  if (actor.id === target.id) {
    return false;
  }
  if (actor.role === 'super_admin') {
    return true;
  }
  if (actor.role === 'admin') {
    return target.role === 'user';
  }
  return false;
}

export function canChangeRoleOrPermissions(
  actor: RbacSubject | null | undefined,
  target: Pick<RbacSubject, 'id' | 'role'>,
): boolean {
  if (!actor || !canAccessCms(actor)) {
    return false;
  }
  if (actor.id === target.id) {
    return false;
  }
  return actor.role === 'super_admin' && hasPermission(actor, 'staff:manage');
}

export function canTransitionArticleStatus(
  actor: RbacSubject | null | undefined,
  targetStatus: ArticleStatus,
): boolean {
  if (!actor || !canAccessCms(actor)) {
    return false;
  }
  if (targetStatus === 'draft') {
    return hasPermission(actor, 'articles:write_draft');
  }
  if (targetStatus === 'in_review') {
    return hasPermission(actor, 'articles:submit_review');
  }
  if (targetStatus === 'published') {
    return hasPermission(actor, 'articles:publish');
  }
  if (targetStatus === 'archived') {
    return hasPermission(actor, 'articles:archive');
  }
  return false;
}
