import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '../context/AuthContext';
import { FoodsPage } from '../pages/FoodsPage';
import { InMemoryCmsDataService } from '../services/cmsRepository';
import { CmsUserRecord } from '../types/models';

const adminActor: CmsUserRecord = {
  id: 'adm-1',
  email: 'admin@oopsieeats.com',
  name: 'Admin Uji',
  role: 'admin',
  status: 'active',
  is_active: true,
  is_profile_complete: true,
  permissions: [],
  created_at: '2026-01-01T00:00:00.000Z',
};

const staffActor: CmsUserRecord = {
  id: 'stf-1',
  email: 'staff@oopsieeats.com',
  name: 'Staf Makanan',
  role: 'staff',
  status: 'active',
  is_active: true,
  is_profile_complete: true,
  permissions: [],
  created_at: '2026-01-01T00:00:00.000Z',
};

describe('OopsieEats CMS 2.0 — Food Database Operations', () => {
  it('renders empty form defaults, 29-class YOLO select, duplicate warning, and transparent Atwater check', async () => {
    const service = new InMemoryCmsDataService();
    render(
      <AuthProvider service={service} initialActor={adminActor}>
        <FoodsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Nasi Goreng Kampung')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Makanan' }));

    // A new form starts empty.
    const nameInput = screen.getByLabelText(/Nama Makanan \(ID\)/i) as HTMLInputElement;
    expect(nameInput.value).toBe('');

    // Official YOLO dropdown contains classes from classes.txt (e.g. rendang, nasi_putih)
    const yoloSelect = screen.getByLabelText(/Kelas Deteksi YOLO/i) as HTMLSelectElement;
    expect(yoloSelect.options.length).toBeGreaterThanOrEqual(30); // empty option + 29 classes

    // Duplicate warning when typing existing seeded food name
    fireEvent.change(nameInput, { target: { value: 'Nasi Goreng Kampung' } });
    expect(screen.getByText(/Sudah ada item dengan nama serupa/i)).toBeInTheDocument();

    // Transparent Atwater preview updates live
    fireEvent.change(screen.getByLabelText(/Kalori \(kkal \/ 100g\)/i), { target: { value: '165' } });
    fireEvent.change(screen.getByLabelText(/Protein \(g\)/i), { target: { value: '31' } });
    fireEvent.change(screen.getByLabelText(/Karbohidrat \(g\)/i), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(/Lemak \(g\)/i), { target: { value: '3.6' } });
    expect(screen.getByTestId('atwater-preview')).toHaveTextContent(/Atwater Valid/i);
  });

  it('allows staff to edit and archive foods but hides permanent delete and CSV export', async () => {
    const service = new InMemoryCmsDataService();
    const toggleSpy = vi.spyOn(service, 'toggleFoodActive');

    render(
      <AuthProvider service={service} initialActor={staffActor}>
        <FoodsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Nasi Goreng Kampung')).toBeInTheDocument();
    });

    // Staff cannot see permanent Delete or CSV Export
    expect(screen.queryByRole('button', { name: /Ekspor CSV/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Hapus$/i })).not.toBeInTheDocument();

    // Staff CAN archive/deactivate food
    const archiveBtns = screen.getAllByRole('button', { name: /Nonaktifkan/i });
    fireEvent.click(archiveBtns[0]);

    await waitFor(() => {
      expect(toggleSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('supports bulk CSV import preview with Atwater validation and imports valid rows', async () => {
    const service = new InMemoryCmsDataService();
    render(
      <AuthProvider service={service} initialActor={adminActor}>
        <FoodsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Impor Massal/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Impor Massal/i }));
    const textarea = screen.getByLabelText(/Tempel data CSV atau JSON/i);
    fireEvent.change(textarea, {
      target: {
        value:
          'name,category,yolo_class,calories_per_100g,protein_per_100g,carbs_per_100g,fat_per_100g\nTahu Bacem,Protein Nabati,tahu_goreng,150,12,8,8',
      },
    });

    expect(screen.getByText(/1 baris siap diimpor/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Impor 1 Makanan/i }));

    await waitFor(() => {
      expect(screen.getByText('Tahu Bacem')).toBeInTheDocument();
    });
  });
});
