import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  NeoModal,
  PageHeader,
  ReauthModal,
  ToastBanner,
} from '../components/NeoPrimitives';
import { AccountStatusBadge, ArticleStatusBadge, RoleBadge } from '../components/NeoComponents';

describe('OopsieEats CMS 2.0 — Accessible Neo-Brutalist Primitives', () => {
  it('NeoModal sets dialog semantics and closes on Escape and backdrop click', () => {
    const onClose = vi.fn();
    render(
      <NeoModal open title="Dialog Uji" onClose={onClose}>
        <p>Isi dialog uji</p>
      </NeoModal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Dialog Uji' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('neo-modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('ConfirmDialog triggers confirm and cancel callbacks cleanly', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Hapus Makanan"
        message="Data makanan akan dihapus permanen dari katalog."
        confirmLabel="Ya, Hapus"
        tone="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole('alertdialog', { name: 'Hapus Makanan' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Hapus' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('ReauthModal submits password and displays validation/error feedback', () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(
      <ReauthModal
        open
        reason="Konfirmasi ulang diperlukan untuk mengubah role staf."
        error="Kata sandi tidak cocok."
        submitting={false}
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Kata sandi tidak cocok.');
    const input = screen.getByLabelText(/Kata Sandi Saat Ini/i);
    fireEvent.change(input, { target: { value: 'Rahasia123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi & Lanjutkan/i }));
    expect(onSubmit).toHaveBeenCalledWith('Rahasia123!');
  });

  it('ToastBanner and InlineAlert expose accessible live regions', () => {
    const onDismiss = vi.fn();
    render(
      <>
        <ToastBanner
          toast={{ id: 1, tone: 'error', message: 'Gagal menyimpan data ke server.' }}
          onDismiss={onDismiss}
        />
        <InlineAlert tone="warning" title="Perhatian">
          Periksa kembali rumus Atwater sebelum menyimpan.
        </InlineAlert>
        <PageHeader title="Katalog Makanan" subtitle="Kelola nutrisi per 100g" />
        <EmptyState
          title="Belum ada data"
          description="Tambahkan data pertama Anda untuk memulai."
          actionLabel="Tambah Sekarang"
          onAction={onDismiss}
        />
      </>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Gagal menyimpan data ke server.');
    expect(screen.getByText('Perhatian')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Katalog Makanan' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Sekarang' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('renders beginner-friendly Indonesian badges without screaming jargon', () => {
    render(
      <>
        <RoleBadge role="super_admin" />
        <RoleBadge role="staff" />
        <AccountStatusBadge status="pending_profile" />
        <ArticleStatusBadge status="in_review" />
      </>,
    );

    expect(screen.getByText('Super Admin')).toBeInTheDocument();
    expect(screen.getByText('Staf Makanan')).toBeInTheDocument();
    expect(screen.getByText('Profil Belum Lengkap')).toBeInTheDocument();
    expect(screen.getByText('Menunggu Review')).toBeInTheDocument();
  });
});
