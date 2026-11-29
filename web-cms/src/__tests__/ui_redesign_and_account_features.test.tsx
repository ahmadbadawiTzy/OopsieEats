import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { AccountSettingsModal } from '../components/AccountSettingsModal';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';
import { DashboardPage } from '../pages/DashboardPage';
import { LoginPage } from '../pages/LoginPage';
import { InMemoryCmsDataService } from '../services/cmsRepository';
import { CmsUserRecord } from '../types/models';

const mockSuperAdmin: CmsUserRecord = {
  id: 'sa-001',
  name: 'Super Admin Test',
  email: 'superadmin@oopsieeats.com',
  role: 'super_admin',
  status: 'active',
  permissions: ['dashboard:view', 'users:read', 'foods:write', 'articles:publish', 'staff:manage', 'audit_logs:read'],
  is_active: true,
  is_profile_complete: true,
  created_at: '2026-04-01T08:00:00.000Z',
};

const mockAdmin: CmsUserRecord = {
  id: 'adm-001',
  name: 'Admin Test',
  email: 'admin@oopsieeats.com',
  role: 'admin',
  status: 'active',
  permissions: ['dashboard:view', 'users:read', 'foods:write', 'articles:publish'],
  is_active: true,
  is_profile_complete: true,
  created_at: '2026-04-01T08:00:00.000Z',
};

const mockEditor: CmsUserRecord = {
  id: 'ed-001',
  name: 'Editor Test',
  email: 'editor@oopsieeats.com',
  role: 'content_editor',
  status: 'active',
  permissions: ['dashboard:view', 'articles:write_draft', 'articles:submit_review'],
  is_active: true,
  is_profile_complete: true,
  created_at: '2026-04-01T08:00:00.000Z',
};

const mockStaff: CmsUserRecord = {
  id: 'st-001',
  name: 'Staff Test',
  email: 'staff@oopsieeats.com',
  role: 'staff',
  status: 'active',
  permissions: ['dashboard:view', 'foods:read'],
  is_active: true,
  is_profile_complete: true,
  created_at: '2026-04-01T08:00:00.000Z',
};

describe('OopsieEats Web CMS — Professional UI/UX & Account Feature Suite', () => {
  describe('1. Logout Confirmation Modal Interactivity', () => {
    it('cancels logout flow when user clicks Batal or Close button', () => {
      const onConfirm = vi.fn();
      const onClose = vi.fn();

      const { rerender } = render(
        <LogoutConfirmModal isOpen={true} onClose={onClose} onConfirm={onConfirm} />
      );

      expect(screen.getByText(/Konfirmasi Keluar Sesi/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Apakah Anda yakin ingin mengakhiri sesi operasional CMS/i)
      ).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('btn-cancel-logout'));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(onConfirm).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('btn-close-logout-modal'));
      expect(onClose).toHaveBeenCalledTimes(2);
      expect(onConfirm).not.toHaveBeenCalled();

      rerender(<LogoutConfirmModal isOpen={false} onClose={onClose} onConfirm={onConfirm} />);
      expect(screen.queryByText(/Konfirmasi Keluar Sesi/i)).not.toBeInTheDocument();
    });

    it('executes logout action when user confirms logout', async () => {
      const onConfirm = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();

      render(<LogoutConfirmModal isOpen={true} onClose={onClose} onConfirm={onConfirm} />);
      fireEvent.click(screen.getByTestId('btn-confirm-logout'));

      await waitFor(() => {
        expect(onConfirm).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('2. Self-Service Account Settings & Password Update Modal', () => {
    it('renders profile details and security session info tabs', () => {
      const service = new InMemoryCmsDataService();

      render(
        <AuthProvider service={service} initialActor={mockSuperAdmin}>
          <AccountSettingsModal isOpen={true} onClose={vi.fn()} />
        </AuthProvider>
      );

      // Tab Profil Staf (default)
      expect(screen.getByText(/Detail Otorisasi & Hak Akses/i)).toBeInTheDocument();
      expect(screen.getByText('sa-001')).toBeInTheDocument();

      // Tab Info Sesi
      fireEvent.click(screen.getByTestId('tab-security'));
      expect(screen.getByText(/Parameter Keamanan Aktif/i)).toBeInTheDocument();
      expect(screen.getByText(/HTTPS \/ TLS 1.3 Terverifikasi/i)).toBeInTheDocument();
    });

    it('validates password requirements and triggers changePassword method', async () => {
      const service = new InMemoryCmsDataService();
      const changePasswordSpy = vi.spyOn(service, 'changePassword');

      render(
        <AuthProvider service={service} initialActor={mockSuperAdmin}>
          <AccountSettingsModal isOpen={true} onClose={vi.fn()} />
        </AuthProvider>
      );

      // Buka Tab Password
      fireEvent.click(screen.getByTestId('tab-password'));

      // 1. Password mismatch validation
      fireEvent.change(screen.getByTestId('input-current-password'), { target: { value: 'password123' } });
      fireEvent.change(screen.getByTestId('input-new-password'), { target: { value: 'newSecurePassword456!' } });
      fireEvent.change(screen.getByTestId('input-confirm-password'), { target: { value: 'differentPassword789' } });
      fireEvent.click(screen.getByTestId('btn-submit-change-password'));

      await waitFor(() => {
        expect(screen.getByTestId('account-settings-error')).toHaveTextContent(/Konfirmasi kata sandi baru tidak cocok/i);
      });
      expect(changePasswordSpy).not.toHaveBeenCalled();

      // 2. Successful password change
      fireEvent.change(screen.getByTestId('input-confirm-password'), { target: { value: 'newSecurePassword456!' } });
      fireEvent.click(screen.getByTestId('btn-submit-change-password'));

      await waitFor(() => {
        expect(screen.getByTestId('account-settings-success')).toHaveTextContent(/Kata sandi berhasil diperbarui dengan aman/i);
      });
      expect(changePasswordSpy).toHaveBeenCalledWith(mockSuperAdmin, 'password123', 'newSecurePassword456!');
    });

    it('allows requesting password reset email link', async () => {
      const service = new InMemoryCmsDataService();
      const sendResetSpy = vi.spyOn(service, 'sendPasswordReset');

      render(
        <AuthProvider service={service} initialActor={mockSuperAdmin}>
          <AccountSettingsModal isOpen={true} onClose={vi.fn()} />
        </AuthProvider>
      );

      fireEvent.click(screen.getByTestId('tab-password'));
      fireEvent.click(screen.getByTestId('btn-request-reset-email'));

      await waitFor(() => {
        expect(sendResetSpy).toHaveBeenCalledWith('superadmin@oopsieeats.com');
      });
      expect(screen.getByText(/Tautan Terkirim ke Email/i)).toBeInTheDocument();
    });
  });

  describe('3. Role-Specific Dashboard Views & Error Retry State', () => {
    it('renders Super Admin view with Command Center, Backend Status, and Shortcuts', async () => {
      const service = new InMemoryCmsDataService();

      render(
        <AuthProvider service={service} initialActor={mockSuperAdmin}>
          <DashboardPage />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText(/Ringkasan Operasional OopsieEats — Pusat Komando Super Admin/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/DATABASE BACKEND/i)).toBeInTheDocument();
      expect(screen.getByText(/MEDIA STORAGE/i)).toBeInTheDocument();
      expect(screen.getByText(/AUTENTIKASI & ENKRIPSI/i)).toBeInTheDocument();
      expect(screen.getByTestId('shortcut-staff-btn')).toBeInTheDocument();
      expect(screen.getByTestId('shortcut-users-btn')).toBeInTheDocument();
      expect(screen.getByTestId('shortcut-food-btn')).toBeInTheDocument();
    });

    it('renders Admin view with Attention Queue when articles are in review', async () => {
      const service = new InMemoryCmsDataService();
      vi.spyOn(service, 'getDashboardSummary').mockResolvedValueOnce({
        users: { total: 10, active: 8, pending_profile: 1, suspended: 1, staff_count: 4 },
        content: {
          articles_total: 6,
          articles_published: 3,
          articles_in_review: 2,
          articles_draft: 1,
          articles_archived: 0,
          categories_total: 4,
          foods_total: 20,
          announcements_active: 1,
          media_total: 5,
        },
        recent_logs: [],
      });

      render(
        <AuthProvider service={service} initialActor={mockAdmin}>
          <DashboardPage />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText(/Perhatian: 2 Artikel Menunggu Tinjauan Editorial/i)).toBeInTheDocument();
      });

      expect(screen.getByTestId('btn-action-review-queue')).toBeInTheDocument();
    });

    it('renders Content Editor view with Editorial Pipeline & Guidelines', async () => {
      const service = new InMemoryCmsDataService();

      render(
        <AuthProvider service={service} initialActor={mockEditor}>
          <DashboardPage />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText(/Meja Redaksi & Edukasi Gizi/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/Pipeline Status Editorial/i)).toBeInTheDocument();
      expect(screen.getByText(/Pedoman Penulisan Gizi OopsieEats/i)).toBeInTheDocument();
      expect(screen.getByTestId('shortcut-write-article')).toBeInTheDocument();
    });

    it('renders Staff view with Atwater Formula helper and food shortcuts', async () => {
      const service = new InMemoryCmsDataService();
      vi.spyOn(service, 'getDashboardSummary').mockResolvedValueOnce({
        users: { total: 0, active: 0, pending_profile: 0, suspended: 0, staff_count: 0 },
        content: {
          articles_total: 0,
          articles_published: 0,
          articles_in_review: 0,
          articles_draft: 0,
          articles_archived: 0,
          categories_total: 3,
          foods_total: 12,
          announcements_active: 0,
          media_total: 2,
        },
        recent_logs: [],
      });

      render(
        <AuthProvider service={service} initialActor={mockStaff}>
          <DashboardPage />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByText(/Operasional Staf Katalog/i)).toBeInTheDocument();
      });

      expect(screen.getByText(/Standar Formula Atwater \(Verifikasi Gizi 100g\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Energi \(kkal\) = \(Protein × 4\) \+ \(Karbohidrat × 4\) \+ \(Lemak × 9\)/i)).toBeInTheDocument();
      expect(screen.getByTestId('shortcut-manage-foods')).toBeInTheDocument();
    });

    it('renders Error state and enables Retry button when service fails', async () => {
      const service = new InMemoryCmsDataService();
      const summarySpy = vi.spyOn(service, 'getDashboardSummary');
      summarySpy.mockRejectedValueOnce(new Error('Koneksi Firestore terputus sementara.'));
      summarySpy.mockResolvedValueOnce({
        users: { total: 5, active: 4, pending_profile: 1, suspended: 0, staff_count: 3 },
        content: {
          articles_total: 2,
          articles_published: 2,
          articles_in_review: 0,
          articles_draft: 0,
          articles_archived: 0,
          categories_total: 2,
          foods_total: 10,
          announcements_active: 0,
          media_total: 2,
        },
        recent_logs: [],
      });

      render(
        <AuthProvider service={service} initialActor={mockSuperAdmin}>
          <DashboardPage />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(screen.getByTestId('dashboard-error-state')).toBeInTheDocument();
      });
      expect(screen.getByText(/Koneksi Firestore terputus sementara./i)).toBeInTheDocument();

      // Klik Coba Lagi (Retry)
      fireEvent.click(screen.getByTestId('btn-retry-dashboard'));

      await waitFor(() => {
        expect(screen.queryByTestId('dashboard-error-state')).not.toBeInTheDocument();
        expect(screen.getByText(/Ringkasan Operasional OopsieEats — Pusat Komando Super Admin/i)).toBeInTheDocument();
      });
    });
  });

  describe('4. Login Page Forgot Password Dialog Interactivity', () => {
    it('opens forgot password modal, sends reset link and displays success message', async () => {
      const service = new InMemoryCmsDataService();
      const sendResetSpy = vi.spyOn(service, 'sendPasswordReset');

      render(
        <AuthProvider service={service} initialActor={null}>
          <LoginPage />
        </AuthProvider>
      );

      fireEvent.click(screen.getByTestId('btn-open-forgot-modal'));
      expect(screen.getByText(/Reset Kata Sandi Staf/i)).toBeInTheDocument();

      fireEvent.change(screen.getByTestId('input-forgot-email'), {
        target: { value: 'admin@oopsieeats.com' },
      });
      fireEvent.click(screen.getByTestId('btn-submit-forgot'));

      await waitFor(() => {
        expect(sendResetSpy).toHaveBeenCalledWith('admin@oopsieeats.com');
      });

      expect(screen.getByTestId('forgot-success-banner')).toHaveTextContent(
        /Tautan peresetan kata sandi telah dikirimkan ke admin@oopsieeats.com/i
      );

      fireEvent.click(screen.getByTestId('btn-done-forgot'));
      expect(screen.queryByText(/Reset Kata Sandi Staf/i)).not.toBeInTheDocument();
    });
  });
});
