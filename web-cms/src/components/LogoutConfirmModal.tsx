import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { InlineAlert, NeoModal } from './NeoPrimitives';

interface LogoutConfirmModalProps {
  isOpen: boolean;
  isDirty?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

export const LogoutConfirmModal: React.FC<LogoutConfirmModalProps> = ({
  isOpen,
  isDirty = false,
  onClose,
  onConfirm,
}) => {
  const [loading, setLoading] = useState(false);

  const handleConfirm = async () => {
    setLoading(true);
    try {
      await onConfirm();
    } finally {
      setLoading(false);
    }
  };

  return (
    <NeoModal
      open={isOpen}
      title="Konfirmasi Keluar Sesi"
      onClose={onClose}
      closeDisabled={loading}
      role="alertdialog"
    >
      <div className="neo-stack">
        <p style={{ margin: 0, color: 'var(--neo-ink)' }}>
          Apakah Anda yakin ingin mengakhiri sesi operasional OopsieEats CMS saat ini?
        </p>

        {isDirty ? (
          <InlineAlert tone="warning" title="Perubahan belum disimpan">
            Ada formulir yang belum disimpan. Jika Anda keluar sekarang, perubahan tersebut akan hilang.
          </InlineAlert>
        ) : (
          <div className="neo-card-recess" style={{ fontSize: '0.84rem', color: 'var(--neo-ink-secondary)' }}>
            Sesi autentikasi browser akan dibersihkan dan aktivitas keluar dicatat di jejak audit.
          </div>
        )}

        <div className="neo-row" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            data-testid="btn-cancel-logout"
            disabled={loading}
            onClick={onClose}
            className="neo-btn"
          >
            Batal
          </button>
          <button
            type="button"
            data-testid="btn-confirm-logout"
            disabled={loading}
            onClick={() => void handleConfirm()}
            className="neo-btn neo-btn-alert"
          >
            <LogOut size={16} aria-hidden="true" />
            <span>{loading ? 'Keluar...' : 'Keluar Sesi'}</span>
          </button>
        </div>
      </div>
    </NeoModal>
  );
};
