export type UserRole = 'user' | 'super_admin' | 'admin' | 'content_editor' | 'staff';

export type AccountStatus = 'pending_profile' | 'active' | 'suspended' | 'deleted';

export type PermissionKey =
  | 'cms:access'
  | 'dashboard:view'
  | 'users:read'
  | 'users:suspend'
  | 'users:profile_photo.read'
  | 'foods:read'
  | 'foods:write'
  | 'foods:delete'
  | 'categories:write'
  | 'articles:write_draft'
  | 'articles:submit_review'
  | 'articles:publish'
  | 'articles:archive'
  | 'articles:delete'
  | 'announcements:write'
  | 'media:upload'
  | 'media:delete'
  | 'staff:manage'
  | 'permissions:manage'
  | 'system_config:manage'
  | 'audit_logs:read';

export type ArticleStatus = 'draft' | 'in_review' | 'published' | 'archived';

export interface RbacSubject {
  id: string;
  role: UserRole;
  status: AccountStatus;
  is_active: boolean;
  permissions?: PermissionKey[];
}
