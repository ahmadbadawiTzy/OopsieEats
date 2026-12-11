import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../App';
import { AuthProvider } from '../context/AuthContext';
import { hasPermission } from '../core/rbac';
import { sanitizeSearchQuery, validateLoginCredentials, validateTextLength } from '../core/security';
import { isSafeUserProfilePhotoPath } from '../core/supabase';
import { StaffAccessPage } from '../pages/StaffAccessPage';
import { UsersPage } from '../pages/UsersPage';
import { InMemoryCmsDataService } from '../services/cmsRepository';
import { CmsUserRecord } from '../types/models';

const superAdmin: CmsUserRecord = {
  id: 'staff-super',
  email: 'super@oopsieeats.com',
  name: 'Raka SuperAdmin',
  role: 'super_admin',
  status: 'active',
  is_active: true,
  is_profile_complete: true,
  permissions: [],
  created_at: '2026-01-10T08:00:00.000Z',
};

const plainAdmin: CmsUserRecord = {
  id: 'staff-admin',
  email: 'admin@oopsieeats.com',
  name: 'Bima Admin',
  role: 'admin',
  status: 'active',
  is_active: true,
  is_profile_complete: true,
  permissions: [],
  created_at: '2026-01-10T08:00:00.000Z',
};

describe('OopsieEats CMS 3.0 — UI Modernization, RBAC & Security Hardening', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('supports expandable and collapsible sidebar with localStorage persistence and tooltips', async () => {
    const service = new InMemoryCmsDataService();
    render(<App service={service} initialActor={superAdmin} />);

    const sidebar = await screen.findByTestId('cms-sidebar');
    const toggleBtn = screen.getByTestId('btn-toggle-sidebar');

    expect(sidebar.className).not.toContain('collapsed');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(toggleBtn);
    expect(sidebar.className).toContain('collapsed');
    expect(toggleBtn.getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem('oopsieeats_sidebar_collapsed')).toBe('1');

    const navUsers = screen.getByTestId('nav-users');
    expect(navUsers.getAttribute('data-tooltip')).toBe('Pengguna Aplikasi');

    fireEvent.click(toggleBtn);
    expect(sidebar.className).not.toContain('collapsed');
    expect(localStorage.getItem('oopsieeats_sidebar_collapsed')).toBe('0');
  });

  it('validates login input cleanly and enforces persistent progressive throttling', async () => {
    const service = new InMemoryCmsDataService();
    render(<App service={service} initialActor={null} />);

    const emailInput = screen.getByTestId('input-email');
    const passwordInput = screen.getByTestId('input-password');
    const submitBtn = screen.getByTestId('btn-login-submit');

    fireEvent.change(emailInput, { target: { value: 'invalid-email' } });
    fireEvent.change(passwordInput, { target: { value: '123' } });
    fireEvent.submit(submitBtn.closest('form')!);

    expect(await screen.findByTestId('auth-error-banner')).toBeTruthy();

    fireEvent.change(emailInput, { target: { value: 'super@oopsieeats.com' } });
    fireEvent.change(passwordInput, { target: { value: 'wrong-password-123' } });
    for (let i = 0; i < 5; i += 1) {
      fireEvent.submit(submitBtn.closest('form')!);
      await waitFor(() => expect((submitBtn as HTMLButtonElement).disabled || screen.queryByTestId('auth-error-banner')).toBeTruthy());
    }

    expect(await screen.findByTestId('lockout-banner')).toBeTruthy();
    expect(sessionStorage.getItem('oopsieeats_login_throttle')).toContain('"strikes":1');
  });

  it('enforces audited users:profile_photo.read permission and supports super_admin delegation', async () => {
    const service = new InMemoryCmsDataService();
    const users = await service.listUsers(superAdmin);
    const consumer = users.find((u) => u.role === 'user')!;
    consumer.photo_path = `${consumer.id}/profile/avatar.jpg`;

    expect(hasPermission(superAdmin, 'users:profile_photo.read')).toBe(true);
    expect(hasPermission(plainAdmin, 'users:profile_photo.read')).toBe(false);

    await expect(service.getUserProfilePhotoUrl(plainAdmin, consumer.id)).rejects.toThrow();

    const result = await service.getUserProfilePhotoUrl(superAdmin, consumer.id);
    expect(result?.source).toBe('signed_storage');
    expect(result?.url).toContain(consumer.photo_path);

    const logs = await service.listAuditLogs(superAdmin);
    expect(logs.some((l) => l.action === 'USER_PROFILE_PHOTO_VIEW' && l.entity_id === consumer.id)).toBe(true);

    const adminInRepo = users.find((u) => u.role === 'admin')!;
    const delegatedAdmin = await service.updateStaffRoleAndPermissions(
      superAdmin,
      adminInRepo.id,
      'admin',
      ['users:profile_photo.read', 'staff:manage'],
    );
    expect(delegatedAdmin.permissions).toEqual(['users:profile_photo.read']);
    expect(hasPermission(delegatedAdmin, 'users:profile_photo.read')).toBe(true);
  });

  it('shows protected profile photo control for super_admin and restricted notice for plain admin in UsersPage', async () => {
    const service = new InMemoryCmsDataService();
    const list = await service.listUsers(superAdmin);
    const consumer = list.find((u) => u.role === 'user')!;
    consumer.photo_path = `${consumer.id}/profile/avatar.jpg`;

    const { unmount } = render(
      <AuthProvider service={service} initialActor={superAdmin}>
        <UsersPage />
      </AuthProvider>,
    );

    const inspectBtn = await screen.findByTestId(`btn-inspect-${consumer.id}`);
    fireEvent.click(inspectBtn);

    // Foto profil dimuat otomatis saat modal detail dibuka (tanpa klik tombol)
    const img = await screen.findByTestId('user-profile-photo-img');
    expect(img.getAttribute('src')).toContain(consumer.photo_path);

    unmount();

    render(
      <AuthProvider service={service} initialActor={plainAdmin}>
        <UsersPage />
      </AuthProvider>,
    );
    const inspectBtn2 = await screen.findByTestId(`btn-inspect-${consumer.id}`);
    fireEvent.click(inspectBtn2);

    expect(screen.queryByTestId('btn-load-user-photo')).toBeNull();
    expect(screen.getByTestId('user-profile-photo-section').textContent).toContain('Terbatas');
  });

  it('renders RBAC permission matrix in StaffAccessPage and validates input security helpers', async () => {
    const service = new InMemoryCmsDataService();
    render(
      <AuthProvider service={service} initialActor={superAdmin}>
        <StaffAccessPage />
      </AuthProvider>,
    );

    const matrix = await screen.findByTestId('rbac-permission-matrix');
    fireEvent.click(within(matrix).getByText('Matriks izin peran'));
    for (const [label, expected] of [
      ['Lihat foto profil privat', ['Bawaan', 'Delegasi', '—', '—']],
      ['Terbitkan artikel', ['Bawaan', 'Bawaan', 'Delegasi', '—']],
    ] as const) {
      const row = within(matrix).getByRole('row', { name: new RegExp(label) });
      expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(expected);
    }

    expect(validateLoginCredentials('bad', '123456')).toContain('Format alamat email');
    expect(validateLoginCredentials('staf@oopsieeats.com', '123')).toContain('6 hingga 128');
    expect(validateLoginCredentials('staf@oopsieeats.com', 'Password123!')).toBeNull();
    expect(validateTextLength('ab', 'Judul', 5, 180)).toContain('minimal 5');
    expect(sanitizeSearchQuery('abc\u0000def')).toBe('abcdef');
    expect(isSafeUserProfilePhotoPath('../secret.jpg', 'uid-1')).toBe(false);
    expect(isSafeUserProfilePhotoPath('cms-media/uid-1/a.jpg', 'uid-1')).toBe(false);
    expect(isSafeUserProfilePhotoPath('uid-1/meals/scan-1.jpg', 'uid-1')).toBe(false);
    expect(isSafeUserProfilePhotoPath('uid-1/profile/avatar.jpg', 'uid-1')).toBe(true);
  });

  it('revokes profile photo delegation cleanly on revoke or role downgrade and blocks ordinary staff', async () => {
    const service = new InMemoryCmsDataService();
    const list = await service.listUsers(superAdmin);
    const consumer = list.find((u) => u.role === 'user')!;
    consumer.photo_path = `${consumer.id}/profile/avatar.jpg`;

    const adminTarget = list.find((u) => u.role === 'admin' && u.status === 'active')!;
    const editorTarget = list.find((u) => u.role === 'content_editor' && u.status === 'active')!;

    // 1. Grant users:profile_photo.read to admin
    const grantedAdmin = await service.updateStaffRoleAndPermissions(
      superAdmin,
      adminTarget.id,
      'admin',
      ['users:profile_photo.read'],
    );
    expect(hasPermission(grantedAdmin, 'users:profile_photo.read')).toBe(true);
    const res = await service.getUserProfilePhotoUrl(grantedAdmin, consumer.id);
    expect(res?.url).toContain(consumer.photo_path);

    // 2. Revoke delegation -> access immediately denied
    const revokedAdmin = await service.updateStaffRoleAndPermissions(
      superAdmin,
      adminTarget.id,
      'admin',
      [],
    );
    expect(hasPermission(revokedAdmin, 'users:profile_photo.read')).toBe(false);
    await expect(service.getUserProfilePhotoUrl(revokedAdmin, consumer.id)).rejects.toThrow();

    // 3. Attempting to grant users:profile_photo.read to content_editor or staff strips the permission
    const downgraded = await service.updateStaffRoleAndPermissions(
      superAdmin,
      editorTarget.id,
      'staff',
      ['users:profile_photo.read', 'articles:publish'],
    );
    expect(downgraded.permissions).toEqual([]);
    expect(hasPermission(downgraded, 'users:profile_photo.read')).toBe(false);
    await expect(service.getUserProfilePhotoUrl(downgraded, consumer.id)).rejects.toThrow();
  });

  it('enforces profile photo delegation bounds in firestore.rules and supabase_storage_rls.sql', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const rules = fs.readFileSync(path.resolve(__dirname, '../../../firestore.rules'), 'utf8');
    const sql = fs.readFileSync(path.resolve(__dirname, '../../../scripts/supabase_storage_rls.sql'), 'utf8');

    expect(rules).toContain("data.role == 'admin' && data.permissions == ['users:profile_photo.read']");
    expect(rules).toContain("data.new_role == 'admin' && data.new_permissions == ['users:profile_photo.read']");

    expect(sql).toContain('oopsieeats_can_read_profile_photos');
    expect(sql).toContain("'users:profile_photo.read' = ANY(permissions)");
    expect(sql).toContain("(storage.foldername(name))[2] = 'profile'");
    expect(sql).toContain("name NOT LIKE '%..%'");
  });
});
