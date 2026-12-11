import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { validateAtwater } from '../core/atwater';
import {
  canAccessCms,
  canChangeRoleOrPermissions,
  canManageTargetUser,
  canTransitionArticleStatus,
  hasPermission,
  resolveAccountStatus,
} from '../core/rbac';
import { validateMediaUploadFile } from '../core/supabase';
import { InMemoryCmsDataService } from '../services/cmsRepository';

describe('OopsieEats Web CMS — RBAC, Security, Atwater & UI Suite', () => {
  describe('1. Backward-Compatible AccountStatus & Role Decoupling', () => {
    it('resolves legacy Firestore user documents without status field deterministically', () => {
      expect(resolveAccountStatus({ role: 'user', is_active: true, is_profile_complete: false })).toBe(
        'pending_profile',
      );
      expect(resolveAccountStatus({ role: 'user', is_active: true, age: 24, weight: 65, height: 170 })).toBe(
        'active',
      );
      expect(resolveAccountStatus({ role: 'user', is_active: false, is_profile_complete: true })).toBe(
        'suspended',
      );
      expect(resolveAccountStatus({ role: 'admin', is_active: true })).toBe('suspended');
      expect(resolveAccountStatus({ role: 'admin', status: 'unknown', is_active: true })).toBe('suspended');
      expect(resolveAccountStatus({ role: 'user', status: 'deleted', is_active: false })).toBe('deleted');
    });

    it('strictly blocks consumer role (user) and suspended/deleted accounts from Web CMS access', () => {
      expect(
        canAccessCms({ id: 'u1', role: 'user', status: 'active', is_active: true }),
      ).toBe(false);
      expect(
        canAccessCms({ id: 's1', role: 'admin', status: 'suspended', is_active: false }),
      ).toBe(false);
      expect(
        canAccessCms({ id: 's2', role: 'super_admin', status: 'deleted', is_active: false }),
      ).toBe(false);
      expect(
        canAccessCms({ id: 's3', role: 'content_editor', status: 'active', is_active: true }),
      ).toBe(true);
    });
  });

  describe('2. Role Capabilities & Hierarchy Boundaries (super_admin vs admin vs content_editor)', () => {
    const superAdmin = {
      id: 'sa-1',
      role: 'super_admin' as const,
      status: 'active' as const,
      is_active: true,
    };
    const admin = {
      id: 'adm-1',
      role: 'admin' as const,
      status: 'active' as const,
      is_active: true,
    };
    const editorNoPublish = {
      id: 'ed-1',
      role: 'content_editor' as const,
      status: 'active' as const,
      is_active: true,
      permissions: [],
    };
    const editorWithPublish = {
      id: 'ed-2',
      role: 'content_editor' as const,
      status: 'active' as const,
      is_active: true,
      permissions: ['articles:publish' as const],
    };
    const consumer = {
      id: 'usr-1',
      role: 'user' as const,
      status: 'active' as const,
      is_active: true,
    };

    it('scopes staff to least-privilege food operator capabilities', () => {
      const staff = { ...admin, role: 'staff' as const };
      expect(canAccessCms(staff)).toBe(true);
      expect(hasPermission(staff, 'dashboard:view')).toBe(true);
      expect(hasPermission(staff, 'foods:read')).toBe(true);
      expect(hasPermission(staff, 'foods:write')).toBe(true);
      expect(hasPermission(staff, 'foods:delete')).toBe(false);
      expect(hasPermission(staff, 'staff:manage')).toBe(false);
      expect(hasPermission(staff, 'users:read')).toBe(false);
      expect(hasPermission(staff, 'system_config:manage')).toBe(false);
      expect(canAccessCms({ ...staff, status: 'pending_profile' })).toBe(false);
    });

    it('prevents admin from modifying super_admin, other admin, or content_editor accounts', () => {
      expect(canManageTargetUser(admin, consumer)).toBe(true);
      expect(canManageTargetUser(admin, superAdmin)).toBe(false);
      expect(canManageTargetUser(admin, { id: 'adm-2', role: 'admin' })).toBe(false);
      expect(canManageTargetUser(admin, editorNoPublish)).toBe(false);
      expect(canChangeRoleOrPermissions(admin, consumer)).toBe(false);
      expect(canChangeRoleOrPermissions(superAdmin, admin)).toBe(true);
    });

    it('restricts content_editor from publishing articles unless granted articles:publish', () => {
      expect(canTransitionArticleStatus(editorNoPublish, 'draft')).toBe(true);
      expect(canTransitionArticleStatus(editorNoPublish, 'in_review')).toBe(true);
      expect(canTransitionArticleStatus(editorNoPublish, 'published')).toBe(false);
      expect(canTransitionArticleStatus(editorNoPublish, 'archived')).toBe(false);

      expect(canTransitionArticleStatus(editorWithPublish, 'published')).toBe(true);
      expect(hasPermission(editorNoPublish, 'users:read')).toBe(false);
      expect(hasPermission(editorNoPublish, 'foods:write')).toBe(false);
      expect(hasPermission(editorNoPublish, 'staff:manage')).toBe(false);
    });
  });

  describe('3. Security & Negative Authorization Scenarios in Service Layer', () => {
    it('rejects consumer (role: user) login and suspended staff login at service layer', async () => {
      const service = new InMemoryCmsDataService();

      await expect(service.loginStaff('budi.user@gmail.com', 'password123')).rejects.toThrow(
        /Akun konsumen \(role: user\) tidak diizinkan masuk ke Web CMS/i,
      );

      await expect(service.loginStaff('suspended.staff@oopsieeats.com', 'password123')).rejects.toThrow(
        /ditangguhkan/i,
      );
    });

    it('blocks content_editor from suspending users, deleting foods, or updating system config', async () => {
      const service = new InMemoryCmsDataService();
      const editor = await service.loginStaff('editor@oopsieeats.com', 'password123');

      await expect(
        service.setUserSuspension(editor, 'user-consumer-1', true, 'Coba suspend'),
      ).rejects.toThrow(/Otorisasi ditolak/i);

      await expect(service.deleteFood(editor, 'food-nasi-goreng')).rejects.toThrow(
        /Otorisasi ditolak/i,
      );

      await expect(
        service.updateSystemConfig(editor, { maintenance_mode: true }),
      ).rejects.toThrow(/Otorisasi ditolak/i);

      await expect(
        service.upsertArticle(editor, {
          title: 'Artikel Tanpa Izin Publish',
          slug: 'artikel-tanpa-izin',
          category_id: 'cat-nutrisi-harian',
          summary: 'Ringkasan',
          content_markdown: 'Isi artikel',
          status: 'published',
        }),
      ).rejects.toThrow(/articles:publish/i);
    });

    it('blocks admin from suspending super_admin or escalating roles/permissions', async () => {
      const service = new InMemoryCmsDataService();
      const admin = await service.loginStaff('admin@oopsieeats.com', 'password123');

      await expect(
        service.setUserSuspension(admin, 'staff-super-1', true, 'Upaya kudeta Super Admin'),
      ).rejects.toThrow(/Otorisasi ditolak/i);

      await expect(
        service.setUserSuspension(admin, 'staff-editor-1', true, 'Upaya suspend sesama staf'),
      ).rejects.toThrow(/Otorisasi ditolak/i);

      await expect(
        service.updateStaffRoleAndPermissions(admin, 'staff-editor-1', 'super_admin', []),
      ).rejects.toThrow(/Hanya Super Admin/i);
    });

    it('enforces session expiration immediately on subsequent administrative operations', async () => {
      const service = new InMemoryCmsDataService();
      const admin = await service.loginStaff('admin@oopsieeats.com', 'password123');
      service.expireSession();

      await expect(service.listUsers(admin)).rejects.toThrow(/Sesi staf telah berakhir/i);
    });
  });

  describe('4. Atwater Nutrition Validator & Media File Validation', () => {
    it('validates 4P + 4C + 9F formula and rejects negative macros or >30% deviation', () => {
      const validChicken = validateAtwater({
        calories_per_100g: 165,
        protein_per_100g: 31,
        carbs_per_100g: 0,
        fat_per_100g: 3.6,
      });
      expect(validChicken.isValid).toBe(true);
      expect(validChicken.expectedCalories).toBeCloseTo(156.4, 1);

      const negativeMacro = validateAtwater({
        calories_per_100g: 150,
        protein_per_100g: -5,
        carbs_per_100g: 20,
        fat_per_100g: 5,
      });
      expect(negativeMacro.isValid).toBe(false);
      expect(negativeMacro.errorMessage).toMatch(/tidak boleh bernilai negatif/i);

      const highDeviation = validateAtwater({
        calories_per_100g: 500,
        protein_per_100g: 10,
        carbs_per_100g: 10,
        fat_per_100g: 2,
      });
      expect(highDeviation.isValid).toBe(false);
      expect(highDeviation.deviationPercent).toBeGreaterThan(30);
    });

    it('validates media MIME types (JPG/PNG/WEBP) and 5MB size limit', () => {
      expect(
        validateMediaUploadFile({ name: 'hero.webp', type: 'image/webp', size: 400_000 }).isValid,
      ).toBe(true);
      expect(
        validateMediaUploadFile({ name: 'script.exe', type: 'application/x-msdownload', size: 1024 })
          .isValid,
      ).toBe(false);
      expect(
        validateMediaUploadFile({ name: 'huge.png', type: 'image/png', size: 6 * 1024 * 1024 })
          .isValid,
      ).toBe(false);
    });
  });

  describe('5. End-to-End CRUD & Immutable Audit Log Recording', () => {
    it('records audit logs when super_admin grants articles:publish to content_editor and suspends consumer', async () => {
      const service = new InMemoryCmsDataService();
      const superAdmin = await service.loginStaff('superadmin@oopsieeats.com', 'password123');

      const updatedEditor = await service.updateStaffRoleAndPermissions(
        superAdmin,
        'staff-editor-1',
        'content_editor',
        ['articles:publish'],
      );
      expect(updatedEditor.permissions).toContain('articles:publish');

      // Now login as that content_editor and publish an article
      const promotedEditor = await service.loginStaff('editor@oopsieeats.com', 'password123');
      const publishedArticle = await service.upsertArticle(promotedEditor, {
        title: 'Panduan Protein Nabati Nusantara',
        slug: 'panduan-protein-nabati',
        category_id: 'cat-nutrisi-harian',
        summary: 'Sumber protein tempe dan tahu.',
        content_markdown: '## Tempe & Tahu\nProtein nabati berkualitas tinggi.',
        status: 'published',
      });
      expect(publishedArticle.status).toBe('published');

      // Switch back to super_admin to inspect audit logs
      const saAgain = await service.loginStaff('superadmin@oopsieeats.com', 'password123');
      await service.setUserSuspension(
        saAgain,
        'user-consumer-1',
        true,
        'Penyalahgunaan spam laporan makanan',
      );

      const logs = await service.listAuditLogs(saAgain);
      expect(logs.some((l) => l.action === 'STAFF_ROLE_UPDATE')).toBe(true);
      expect(logs.some((l) => l.action === 'ARTICLE_PUBLISHED' && l.performed_by === 'staff-editor-1')).toBe(
        true,
      );
      expect(logs.some((l) => l.action === 'USER_SUSPEND' && l.entity_id === 'user-consumer-1')).toBe(
        true,
      );
    });
  });

  describe('6. UI/UX Rendering, Route Protection & Zero Emoji Policy', () => {
    it('renders Login page, rejects consumer login with clear alert, and allows staff navigation', async () => {
      const service = new InMemoryCmsDataService();
      const { container } = render(<App service={service} />);

      fireEvent.change(screen.getByTestId('input-email'), {
        target: { value: 'budi.user@gmail.com' },
      });
      fireEvent.change(screen.getByTestId('input-password'), {
        target: { value: 'password123' },
      });
      fireEvent.click(screen.getByTestId('btn-login-submit'));

      await waitFor(() => {
        expect(screen.getByTestId('auth-error-banner')).toHaveTextContent(/Email atau kata sandi salah, atau akses tidak tersedia/i);
      });

      expect(screen.queryByText(/role: user/i)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Tampilkan kata sandi' }));
      expect(screen.getByTestId('input-password')).toHaveAttribute('type', 'text');

      // Now login as Super Admin
      fireEvent.change(screen.getByTestId('input-email'), {
        target: { value: 'superadmin@oopsieeats.com' },
      });
      fireEvent.change(screen.getByTestId('input-password'), {
        target: { value: 'password123' },
      });
      fireEvent.click(screen.getByTestId('btn-login-submit'));

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Ringkasan Operasional' })).toBeInTheDocument();
      });

      // Verify zero emoji characters in rendered UI
      const emojiRegex = /[\u{1F300}-\u{1F9FF}]/u;
      expect(emojiRegex.test(container.textContent ?? '')).toBe(false);

      // Navigate to Food Management & test Live Atwater Simulator
      fireEvent.click(screen.getByTestId('nav-foods'));
      fireEvent.click(await screen.findByRole('button', { name: 'Tambah Makanan' }));
      fireEvent.change(screen.getByLabelText(/Protein \(g\)/i), { target: { value: '25' } });
      fireEvent.change(screen.getByTestId('input-food-calories'), { target: { value: '100' } });
      expect(screen.getByTestId('atwater-status-badge')).toHaveTextContent(/^Atwater Valid/i);

      fireEvent.change(screen.getByTestId('input-food-calories'), {
        target: { value: '800' },
      });
      expect(screen.getByTestId('atwater-status-badge')).toHaveTextContent(/TIDAK VALID/i);

      // Navigate to Staff & Access Management (triggers unsaved-changes guard because form was edited)
      fireEvent.click(screen.getByTestId('nav-staff'));
      fireEvent.click(screen.getByRole('button', { name: 'Pindah Halaman' }));
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Peran dan izin akun' })).toBeInTheDocument();
      });
    });

    it('hides User Management, Food Management, and Staff & Access navigation for content_editor', async () => {
      const service = new InMemoryCmsDataService();
      const editor = await service.loginStaff('editor@oopsieeats.com', 'password123');
      render(<App service={service} initialActor={editor} />);

      await waitFor(() => {
        expect(screen.getByTestId('nav-dashboard')).toBeInTheDocument();
      });
      expect(screen.getByTestId('nav-content')).toBeInTheDocument();
      expect(screen.getByTestId('nav-media')).toBeInTheDocument();
      expect(screen.queryByTestId('nav-users')).not.toBeInTheDocument();
      expect(screen.queryByTestId('nav-foods')).not.toBeInTheDocument();
      expect(screen.queryByTestId('nav-staff')).not.toBeInTheDocument();

      // Open Content Management and verify Publish button is disabled for default content_editor
      fireEvent.click(screen.getByTestId('nav-content'));
      const createBtn = await screen.findByTestId('btn-create-article');
      fireEvent.click(createBtn);
      await waitFor(() => {
        expect(screen.getByTestId('btn-publish-article')).toBeDisabled();
      });
    });

    it('mengunci tombol dan menampilkan countdown lockout setelah 5 kali gagal berturut-turut', async () => {
      const service = new InMemoryCmsDataService();
      render(<App service={service} initialActor={null} />);

      const emailInput = screen.getByTestId('input-email');
      const pwdInput = screen.getByTestId('input-password');
      const submitBtn = screen.getByTestId('btn-login-submit');

      fireEvent.change(emailInput, { target: { value: 'wrong@oopsieeats.com' } });
      fireEvent.change(pwdInput, { target: { value: 'wrong-pass' } });

      for (let i = 0; i < 5; i++) {
        fireEvent.click(submitBtn);
        await waitFor(() => {
          expect(screen.getByTestId('auth-error-banner') || screen.queryByTestId('lockout-banner')).toBeInTheDocument();
        });
      }

      await waitFor(() => {
        expect(screen.getByTestId('lockout-banner')).toHaveTextContent(/Terlalu banyak percobaan gagal \(5\/5\)/i);
        expect(screen.getByTestId('btn-login-submit')).toBeDisabled();
      });
    });
  });
});
