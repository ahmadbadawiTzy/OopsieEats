import React, { useState } from 'react';
import { LogOut, AlertTriangle, X } from 'lucide-react';

interface LogoutConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}

export const LogoutConfirmModal: React.FC<LogoutConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setLoading(true);
    try {
      await onConfirm();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-dialog-title"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(17, 17, 17, 0.72)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '1rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        className="neo-card"
        style={{
          width: '100%',
          maxWidth: '440px',
          background: 'var(--neo-canvas)',
          boxShadow: '8px 8px 0px #111111',
          padding: 0,
          border: '3px solid var(--neo-ink)',
        }}
      >
        {/* Header Modal */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1.25rem 1.5rem',
            borderBottom: '3px solid var(--neo-ink)',
            background: 'var(--neo-paper)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                background: '#FEE2E2',
                border: '2px solid var(--neo-ink)',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#EF4444',
              }}
            >
              <AlertTriangle size={18} />
            </div>
            <h2 id="logout-dialog-title" style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900 }}>
              Konfirmasi Keluar Sesi
            </h2>
          </div>
          <button
            type="button"
            data-testid="btn-close-logout-modal"
            disabled={loading}
            onClick={onClose}
            style={{
              background: 'transparent',
              border: '2px solid var(--neo-ink)',
              borderRadius: '6px',
              padding: '0.35rem',
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Batal dan Tutup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: '1.5rem' }}>
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--neo-ink)', lineHeight: 1.5 }}>
            Apakah Anda yakin ingin mengakhiri sesi operasional CMS OopsieEats saat ini?
          </p>
          <div
            className="neo-card-recess"
            style={{
              marginTop: '1rem',
              padding: '0.85rem 1rem',
              fontSize: '0.8rem',
              color: 'var(--neo-ink-secondary)',
              background: '#F3F0E6',
              border: '1px dashed var(--neo-ink)',
            }}
          >
            Pastikan seluruh pekerjaan atau draft artikel Anda telah disimpan untuk mencegah kehilangan data sebelum keluar.
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              data-testid="btn-cancel-logout"
              disabled={loading}
              onClick={onClose}
              className="neo-btn"
              style={{
                padding: '0.6rem 1.25rem',
                fontWeight: 700,
                background: 'var(--neo-paper)',
              }}
            >
              Batal
            </button>
            <button
              type="button"
              data-testid="btn-confirm-logout"
              disabled={loading}
              onClick={() => void handleConfirm()}
              className="neo-btn"
              style={{
                padding: '0.6rem 1.25rem',
                fontWeight: 800,
                background: '#EF4444',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <LogOut size={16} />
              <span>{loading ? 'Keluar...' : 'Keluar Sesi'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
