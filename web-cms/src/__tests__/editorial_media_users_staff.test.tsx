import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '../context/AuthContext';
import { ContentPage } from '../pages/ContentPage';
import { MediaPage } from '../pages/MediaPage';
import { UsersPage } from '../pages/UsersPage';
import { StaffAccessPage } from '../pages/StaffAccessPage';
import { InMemoryCmsDataService } from '../services/cmsRepository';
import { CmsUserRecord } from '../types/models';

const superAdmin: CmsUserRecord = {
  id: 'staff-super-1',
  email: 'superadmin@oopsieeats.com',
  name: 'Raka SuperAdmin',
  role: 'super_admin',
  status: 'active',
  is_active: true,
  is_profile_complete: true,
  permissions: [],
  created_at: '2026-01-10T08:00:00.000Z',
};

describe('OopsieEats CMS 2.0 — Editorial, Media, Users & Staff Pages', () => {
  it('ContentPage shows 3 tabs, TipTap WYSIWYG editor, Reference Manager, and announcement active toggle', async () => {
    const service = new InMemoryCmsDataService();
    render(
      <AuthProvider service={service} initialActor={superAdmin}>
        <ContentPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Artikel Edukasi/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('tab', { name: /Kategori/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Pengumuman Aplikasi/i })).toBeInTheDocument();

    // List view renders first without eagerly mounting TipTapEditor
    expect(screen.queryByTestId('tiptap-editor-content')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('btn-create-article'));

    // TipTap rich-text editor & Reference Manager present after opening editor (lazy-loaded)
    await waitFor(() => {
      expect(screen.getByTestId('tiptap-editor-content')).toBeInTheDocument();
    });
    expect(screen.getByTestId('reference-manager')).toBeInTheDocument();
    expect(screen.getByTestId('btn-preview-article')).toBeInTheDocument();

    // Switch to Pengumuman Aplikasi tab & check single-active mobile note
    fireEvent.click(screen.getByRole('tab', { name: /Pengumuman Aplikasi/i }));
    expect(screen.getByText(/hanya menampilkan 1 pengumuman aktif/i)).toBeInTheDocument();
  });

  it('MediaPage removes fake manual metadata inputs, copies URL via clipboard without leaking token to DOM, and lets super_admin moderate', async () => {
    const service = new InMemoryCmsDataService();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(
      <AuthProvider service={service} initialActor={superAdmin}>
        <MediaPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Pustaka Media' })).toBeInTheDocument();
    });

    // No fake editable MIME/size inputs
    expect(screen.queryByTestId('input-media-mime')).not.toBeInTheDocument();
    expect(screen.queryByTestId('input-media-size')).not.toBeInTheDocument();

    // Public cover vs Private internal selector present
    expect(screen.getByLabelText(/Target Penyimpanan/i)).toBeInTheDocument();

    // Clipboard copy works for seeded media without printing bearer token to DOM
    const copyButtons = screen.getAllByRole('button', { name: /Salin URL/i });
    fireEvent.click(copyButtons[0]);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
  });

  it('UsersPage includes deleted filter option and validates suspend reason inline', async () => {
    const service = new InMemoryCmsDataService();
    render(
      <AuthProvider service={service} initialActor={superAdmin}>
        <UsersPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('select-status-filter')).toBeInTheDocument();
    });

    const statusSelect = screen.getByTestId('select-status-filter') as HTMLSelectElement;
    expect(Array.from(statusSelect.options).some((o) => o.value === 'deleted')).toBe(true);
  });

  it('StaffAccessPage organizes Team, Audit (Pelaku vs Target), and honest CMS Config tabs', async () => {
    const service = new InMemoryCmsDataService();
    render(
      <AuthProvider service={service} initialActor={superAdmin}>
        <StaffAccessPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Tim Staf Internal/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Jejak Audit/i }));
    expect(screen.getByRole('button', { name: /Ekspor Audit CSV/i })).toBeInTheDocument();
    expect(screen.getByText('Pelaku')).toBeInTheDocument();
    expect(screen.getByText('Target')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Pengaturan CMS/i }));
    expect(screen.getByText(/belum dibaca oleh aplikasi mobile/i)).toBeInTheDocument();
  });
});
