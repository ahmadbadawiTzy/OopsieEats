import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Lock,
  ShieldAlert,
  X,
} from 'lucide-react';
import { CmsToast, ToastTone } from '../context/AuthContext';

export function containDialogFocus(event: KeyboardEvent, dialog: HTMLElement) {
  if (event.key !== 'Tab') return;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]',
  )).filter((control) =>
    control.tabIndex >= 0 && !control.matches(':disabled') && control.getClientRects().length > 0,
  );
  const first = controls[0];
  const last = controls[controls.length - 1];
  const active = document.activeElement;
  if (!first || !dialog.contains(active) || active === dialog || active === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last ?? dialog : first ?? dialog).focus();
  }
}

export const NeoModal: React.FC<{
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  closeDisabled?: boolean;
  role?: 'dialog' | 'alertdialog';
  size?: 'md' | 'lg';
  children: React.ReactNode;
}> = ({
  open,
  title,
  subtitle,
  onClose,
  closeDisabled = false,
  role = 'dialog',
  size = 'md',
  children,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const dismissRef = useRef({ onClose, closeDisabled });
  dismissRef.current = { onClose, closeDisabled };

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (!dialog.contains(document.activeElement)) return;
      if (event.key === 'Escape' && !dismissRef.current.closeDisabled) {
        event.preventDefault();
        dismissRef.current.onClose();
      }
      containDialogFocus(event, dialog);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="neo-modal-backdrop"
      data-testid="neo-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !closeDisabled) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className={`neo-modal ${size === 'lg' ? 'neo-modal-lg' : ''}`}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="neo-modal-header">
          <div>
            <h2 id={titleId} className="neo-modal-title">
              {title}
            </h2>
            {subtitle && <p className="neo-help">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="neo-btn neo-btn-sm"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Tutup dialog"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const confirmClass =
    tone === 'danger'
      ? 'neo-btn neo-btn-alert'
      : tone === 'warning'
        ? 'neo-btn neo-btn-hazard'
        : 'neo-btn neo-btn-lime';

  return (
    <NeoModal
      open={open}
      title={title}
      onClose={onCancel}
      closeDisabled={loading}
      role="alertdialog"
    >
      <div className="neo-stack">
        <p style={{ margin: 0, color: 'var(--neo-ink-secondary)' }}>{message}</p>
        <div className="neo-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="neo-btn" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          <button type="button" className={confirmClass} onClick={onConfirm} disabled={loading}>
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </NeoModal>
  );
};

export const ReauthModal: React.FC<{
  open: boolean;
  reason: string;
  error: string | null;
  submitting: boolean;
  onSubmit: (password: string) => void;
  onGoogleReauth?: () => void;
  onCancel: () => void;
}> = ({ open, reason, error, submitting, onSubmit, onGoogleReauth, onCancel }) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setShowPassword(false);
    }
  }, [open]);

  return (
    <NeoModal
      open={open}
      title="Konfirmasi Keamanan"
      subtitle="Tindakan sensitif memerlukan verifikasi identitas ulang."
      onClose={onCancel}
      closeDisabled={submitting}
      role="dialog"
    >
      <form
        className="neo-stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (password.trim()) {
            onSubmit(password);
          }
        }}
      >
        <InlineAlert tone="warning" title="Verifikasi diperlukan">
          {reason || 'Konfirmasi ulang identitas Anda dengan kata sandi atau akun Google untuk melanjutkan tindakan ini.'}
        </InlineAlert>

        {error && (
          <InlineAlert tone="error" title="Verifikasi gagal">
            {error}
          </InlineAlert>
        )}

        <div className="neo-field">
          <label className="neo-label" htmlFor="reauth-password-input">
            Kata Sandi Saat Ini
          </label>
          <div className="neo-row" style={{ flexWrap: 'nowrap' }}>
            <input
              id="reauth-password-input"
              type={showPassword ? 'text' : 'password'}
              className="neo-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi akun Anda"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              className="neo-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            >
              {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
        </div>

        <div className="neo-row" style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {onGoogleReauth && (
            <button
              type="button"
              data-testid="btn-reauth-google"
              className="neo-btn neo-btn-google"
              onClick={onGoogleReauth}
              disabled={submitting}
            >
              Konfirmasi dengan Google
            </button>
          )}
          <button type="button" className="neo-btn" onClick={onCancel} disabled={submitting}>
            Batal
          </button>
          <button
            type="submit"
            className="neo-btn neo-btn-lime"
            disabled={submitting || !password.trim()}
          >
            <Lock size={16} aria-hidden="true" />
            {submitting ? 'Memverifikasi...' : 'Konfirmasi & Lanjutkan'}
          </button>
        </div>
      </form>
    </NeoModal>
  );
};

export const InlineAlert: React.FC<{
  tone: ToastTone;
  title?: string;
  children: React.ReactNode;
}> = ({ tone, title, children }) => {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'error'
        ? ShieldAlert
        : tone === 'warning'
          ? AlertTriangle
          : Info;

  return (
    <div
      className={`neo-alert neo-alert-${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
    >
      <Icon size={18} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
      <div style={{ minWidth: 0 }}>
        {title && <div style={{ fontWeight: 700, marginBottom: '2px' }}>{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  );
};

export const ToastBanner: React.FC<{
  toast: CmsToast | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'error'
        ? ShieldAlert
        : toast.tone === 'warning'
          ? AlertTriangle
          : Info;

  return (
    <div
      className={`neo-alert neo-alert-${toast.tone} neo-toast`}
      role={toast.tone === 'error' ? 'alert' : 'status'}
      aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
    >
      <Icon size={18} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
      <div style={{ flex: 1, fontWeight: 600 }}>{toast.message}</div>
      <button
        type="button"
        className="neo-btn neo-btn-sm"
        onClick={onDismiss}
        aria-label="Tutup notifikasi"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
};

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <header className="neo-page-header">
    <div>
      <h1 className="neo-page-title">{title}</h1>
      {subtitle && <p className="neo-page-subtitle">{subtitle}</p>}
    </div>
    {actions && <div className="neo-row">{actions}</div>}
  </header>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="neo-empty-state">
    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>{title}</h3>
    <p style={{ margin: 0, maxWidth: 420, color: 'var(--neo-ink-secondary)', fontSize: '0.9rem' }}>
      {description}
    </p>
    {actionLabel && onAction && (
      <button type="button" className="neo-btn neo-btn-lime" onClick={onAction}>
        {actionLabel}
      </button>
    )}
  </div>
);

export const SkeletonBlock: React.FC<{ height?: number; width?: string }> = ({
  height = 24,
  width = '100%',
}) => <div className="neo-skeleton" style={{ height, width }} aria-busy="true" aria-label="Memuat data" />;

export const FieldHelp: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="neo-help">{children}</p>
);
