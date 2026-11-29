import React, { useEffect, useState } from 'react';
import { Clock, Eye, EyeOff, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatWibDateTime } from '../core/security';
import { CmsAuthError } from '../services/cmsRepository';
import { CmsSessionInfo } from '../types/models';
import { AccountStatusBadge, RoleBadge } from './NeoComponents';
import { InlineAlert, NeoModal } from './NeoPrimitives';

interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({ isOpen, onClose }) => {
  const { actor, service } = useAuth();

  const [activeTab, setActiveTab] = useState<'profile' | 'password' | 'security'>('profile');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [sessionInfo, setSessionInfo] = useState<CmsSessionInfo | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setSuccessMessage(null);
      setErrorMessage(null);
      setResetEmailSent(false);
      setActiveTab('profile');
      return;
    }

    let active = true;
    service
      .getSessionInfo?.()
      .then((info) => {
        if (active) setSessionInfo(info);
      })
      .catch(() => {
        if (active) setSessionInfo(null);
      });
    return () => {
      active = false;
    };
  }, [isOpen, service]);

  if (!actor) return null;

  const getPasswordStrength = (pwd: string) => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (pwd.length >= 12) score++;
    if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pwd)) score++;
    return score;
  };

  const strength = getPasswordStrength(newPassword);
  const strengthLabel =
    strength <= 1 ? 'Lemah' : strength <= 3 ? 'Cukup' : 'Kuat';
  const strengthBarClass =
    strength <= 1
      ? 'neo-strength-weak'
      : strength <= 3
        ? 'neo-strength-medium'
        : 'neo-strength-strong';

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (newPassword.length < 8) {
      setErrorMessage('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    if (currentPassword === newPassword) {
      setErrorMessage('Kata sandi baru tidak boleh sama dengan kata sandi saat ini.');
      return;
    }

    setSubmitting(true);
    try {
      await service.changePassword(actor, currentPassword, newPassword);
      setSuccessMessage('Kata sandi berhasil diperbarui.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      if (err instanceof CmsAuthError || err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memperbarui kata sandi. Periksa kembali data Anda.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetEmail = async () => {
    setSendingReset(true);
    setErrorMessage(null);
    try {
      await service.sendPasswordReset(actor.email);
      setResetEmailSent(true);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mengirim tautan reset sandi.');
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <NeoModal
      open={isOpen}
      title="Pengaturan Akun & Keamanan"
      subtitle="Kelola profil staf, kata sandi mandiri, dan status sesi aktif."
      onClose={onClose}
      closeDisabled={submitting}
    >
      <div className="neo-stack">
        {/* Accessible Tab List */}
        <div className="neo-tabs" role="tablist" aria-label="Menu pengaturan akun">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            data-testid="tab-profile"
            className={`neo-tab ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('profile');
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
          >
            Profil Staf
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'password'}
            data-testid="tab-password"
            className={`neo-tab ${activeTab === 'password' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('password');
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
          >
            Ganti Kata Sandi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'security'}
            data-testid="tab-security"
            className={`neo-tab ${activeTab === 'security' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('security');
              setErrorMessage(null);
              setSuccessMessage(null);
            }}
          >
            Info Sesi
          </button>
        </div>

        {errorMessage && (
          <div data-testid="account-settings-error">
            <InlineAlert tone="error">{errorMessage}</InlineAlert>
          </div>
        )}

        {successMessage && (
          <div data-testid="account-settings-success">
            <InlineAlert tone="success">{successMessage}</InlineAlert>
          </div>
        )}

        {/* TAB 1: PROFIL STAF */}
        {activeTab === 'profile' && (
          <div className="neo-stack">
            <div className="neo-card-recess" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div
                aria-hidden="true"
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  background: 'var(--neo-lime)',
                  border: 'var(--neo-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '1.2rem',
                  flexShrink: 0,
                }}
              >
                {actor.name.charAt(0).toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>{actor.name}</div>
                <div style={{ fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
                  {actor.email}
                </div>
                <div className="neo-row" style={{ marginTop: 6 }}>
                  <RoleBadge role={actor.role} />
                  <AccountStatusBadge status={actor.status} />
                </div>
              </div>
            </div>

            <div className="neo-card-recess">
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 10 }}>
                Detail Otorisasi Akun
              </div>
              <div className="neo-grid-2" style={{ gap: 12, fontSize: '0.85rem' }}>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>ID Akun</div>
                  <div className="neo-mono" style={{ fontWeight: 600, wordBreak: 'break-all' }}>
                    {actor.id}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Status Email</div>
                  <div style={{ fontWeight: 700, color: 'var(--neo-green-ink)' }}>
                    {sessionInfo?.emailVerified === false ? 'Belum Terverifikasi' : 'Terverifikasi'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Izin Khusus</div>
                  <div style={{ fontWeight: 600 }}>
                    {actor.permissions.length > 0
                      ? actor.permissions.join(', ')
                      : 'Mengikuti standar peran'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Pengelolaan Peran</div>
                  <div style={{ fontWeight: 600 }}>Dikelola oleh Super Admin</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: GANTI KATA SANDI */}
        {activeTab === 'password' && (
          <form className="neo-stack" onSubmit={(e) => void handlePasswordChange(e)}>
            <div className="neo-field">
              <label className="neo-label" htmlFor="acc-curr-password">
                Kata Sandi Saat Ini
              </label>
              <div className="neo-row" style={{ flexWrap: 'nowrap' }}>
                <input
                  id="acc-curr-password"
                  data-testid="input-current-password"
                  type={showCurrent ? 'text' : 'password'}
                  required
                  className="neo-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Masukkan kata sandi saat ini"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="neo-btn"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label="Toggle kata sandi saat ini"
                >
                  {showCurrent ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div className="neo-field">
              <label className="neo-label" htmlFor="acc-new-password">
                Kata Sandi Baru
              </label>
              <div className="neo-row" style={{ flexWrap: 'nowrap' }}>
                <input
                  id="acc-new-password"
                  data-testid="input-new-password"
                  type={showNew ? 'text' : 'password'}
                  required
                  className="neo-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter dengan huruf, angka, dan simbol"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="neo-btn"
                  onClick={() => setShowNew((prev) => !prev)}
                  aria-label="Toggle kata sandi baru"
                >
                  {showNew ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
              {newPassword.length > 0 && (
                <div>
                  <div className="neo-row-between" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                    <span>Kekuatan kata sandi</span>
                    <span style={{ fontWeight: 700 }}>{strengthLabel}</span>
                  </div>
                  <div className="neo-strength-track">
                    <div
                      className={`neo-strength-fill ${strengthBarClass}`}
                      style={{ width: `${Math.min((strength / 5) * 100, 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="neo-field">
              <label className="neo-label" htmlFor="acc-confirm-password">
                Konfirmasi Kata Sandi Baru
              </label>
              <div className="neo-row" style={{ flexWrap: 'nowrap' }}>
                <input
                  id="acc-confirm-password"
                  data-testid="input-confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  required
                  className="neo-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="neo-btn"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label="Toggle konfirmasi kata sandi"
                >
                  {showConfirm ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              data-testid="btn-submit-change-password"
              disabled={submitting || newPassword.length < 8}
              className="neo-btn neo-btn-lime"
              style={{ width: '100%' }}
            >
              {submitting ? 'Memverifikasi Kredensial...' : 'Perbarui Kata Sandi Saya'}
            </button>

            <div style={{ textAlign: 'center', fontSize: '0.84rem', color: 'var(--neo-ink-secondary)' }}>
              Lupa kata sandi saat ini?{' '}
              <button
                type="button"
                data-testid="btn-request-reset-email"
                onClick={() => void handleSendResetEmail()}
                disabled={sendingReset || resetEmailSent}
                className="neo-btn neo-btn-sm"
                style={{ marginLeft: 4 }}
              >
                {resetEmailSent
                  ? 'Tautan Terkirim ke Email'
                  : sendingReset
                    ? 'Mengirim...'
                    : 'Kirim Tautan Reset via Email'}
              </button>
            </div>
          </form>
        )}

        {/* TAB 3: INFO SESI (DATA NYATA) */}
        {activeTab === 'security' && (
          <div className="neo-stack">
            <div className="neo-card-recess">
              <div className="neo-row" style={{ marginBottom: 8 }}>
                <Shield size={17} aria-hidden="true" />
                <strong style={{ fontSize: '0.92rem' }}>Status Sesi Aktif</strong>
              </div>
              <div className="neo-grid-2" style={{ gap: 10, fontSize: '0.84rem' }}>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Waktu Login</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.authTimeIso ? formatWibDateTime(sessionInfo.authTimeIso) : 'Sesi aktif'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Batas Sesi (Maks 8 Jam)</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.expiresAtIso
                      ? `${formatWibDateTime(sessionInfo.expiresAtIso)} (${sessionInfo.remainingMinutes ?? 0} menit lagi)`
                      : 'Maksimal 8 jam sejak masuk'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Penyimpanan Sesi</div>
                  <div style={{ fontWeight: 600 }}>Memori browser (otomatis bersih saat tab ditutup)</div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Autentikasi 2 Faktor (MFA)</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.mfaSupported ? 'Aktif pada sesi ini' : 'Tidak aktif (Firebase Spark Tier)'}
                  </div>
                </div>
              </div>
            </div>

            <div className="neo-card-recess">
              <div className="neo-row" style={{ marginBottom: 6 }}>
                <Clock size={16} aria-hidden="true" />
                <strong style={{ fontSize: '0.9rem' }}>Perlindungan yang Berlaku</strong>
              </div>
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <li>Jeda otomatis di halaman masuk setelah 5 percobaan gagal berturut-turut, didukung pembatasan Firebase Auth.</li>
                <li>Tindakan sensitif (tangguhkan pengguna atau ubah peran staf) meminta konfirmasi kata sandi ulang setelah 5 menit.</li>
                <li>Aktivitas penting dicatat ke log audit permanen di Firestore.</li>
              </ul>
            </div>

            <InlineAlert tone="info" title="Pemulihan Kata Sandi">
              Tautan reset kata sandi resmi hanya dikirim ke email akun terdaftar: <strong>{actor.email}</strong>.
            </InlineAlert>
          </div>
        )}
      </div>
    </NeoModal>
  );
};
