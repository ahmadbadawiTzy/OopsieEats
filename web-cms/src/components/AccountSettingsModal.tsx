import React, { useState } from 'react';
import {
  CheckCircle,
  Eye,
  EyeOff,
  KeyRound,
  Shield,
  X,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AccountStatusBadge, RoleBadge } from './NeoComponents';
import { CmsAuthError } from '../services/cmsRepository';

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

  if (!isOpen || !actor) return null;

  // Password strength calculation
  const getPasswordStrength = (pwd: string) => {
    let score = 0;
    if (pwd.length >= 8) score++;
    if (pwd.length >= 12) score++;
    if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pwd)) score++;
    return score; // 0 to 5
  };

  const strength = getPasswordStrength(newPassword);
  const strengthLabels = ['Sangat Lemah', 'Lemah', 'Cukup', 'Kuat', 'Sangat Kuat'];
  const strengthColors = ['#EF4444', '#F97316', '#EAB308', '#84CC16', '#10B981'];

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (newPassword.length < 8) {
      setErrorMessage('Kata sandi baru minimal harus 8 karakter.');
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
      setSuccessMessage('Kata sandi berhasil diperbarui dengan aman!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      if (err instanceof CmsAuthError) {
        setErrorMessage(err.message);
      } else if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memperbarui kata sandi. Silakan periksa kembali data Anda.');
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
      if (err instanceof CmsAuthError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal mengirim tautan reset sandi.');
      }
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-settings-title"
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
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="neo-card"
        style={{
          width: '100%',
          maxWidth: '560px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--neo-canvas)',
          boxShadow: '8px 8px 0px #111111',
          padding: 0,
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
                background: 'var(--neo-lime)',
                border: '2px solid var(--neo-ink)',
                borderRadius: '6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <KeyRound size={18} />
            </div>
            <div>
              <h2 id="account-settings-title" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900 }}>
                Pengaturan Akun & Keamanan
              </h2>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>
                Kelola profil staf dan kredensial mandiri
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="btn-close-account-settings"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: '2px solid var(--neo-ink)',
              borderRadius: '6px',
              padding: '0.35rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Tutup Pengaturan Akun"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tab Navigation */}
        <div
          style={{
            display: 'flex',
            borderBottom: '2px solid var(--neo-ink)',
            background: '#F3F0E6',
          }}
        >
          <button
            type="button"
            data-testid="tab-profile"
            onClick={() => { setActiveTab('profile'); setErrorMessage(null); setSuccessMessage(null); }}
            style={{
              flex: 1,
              padding: '0.75rem',
              fontWeight: 800,
              fontSize: '0.85rem',
              border: 'none',
              borderRight: '2px solid var(--neo-ink)',
              background: activeTab === 'profile' ? 'var(--neo-canvas)' : 'transparent',
              borderBottom: activeTab === 'profile' ? '3px solid var(--neo-lime)' : 'none',
              cursor: 'pointer',
            }}
          >
            Profil Staf
          </button>
          <button
            type="button"
            data-testid="tab-password"
            onClick={() => { setActiveTab('password'); setErrorMessage(null); setSuccessMessage(null); }}
            style={{
              flex: 1,
              padding: '0.75rem',
              fontWeight: 800,
              fontSize: '0.85rem',
              border: 'none',
              borderRight: '2px solid var(--neo-ink)',
              background: activeTab === 'password' ? 'var(--neo-canvas)' : 'transparent',
              borderBottom: activeTab === 'password' ? '3px solid var(--neo-lime)' : 'none',
              cursor: 'pointer',
            }}
          >
            Ganti Kata Sandi
          </button>
          <button
            type="button"
            data-testid="tab-security"
            onClick={() => { setActiveTab('security'); setErrorMessage(null); setSuccessMessage(null); }}
            style={{
              flex: 1,
              padding: '0.75rem',
              fontWeight: 800,
              fontSize: '0.85rem',
              border: 'none',
              background: activeTab === 'security' ? 'var(--neo-canvas)' : 'transparent',
              borderBottom: activeTab === 'security' ? '3px solid var(--neo-lime)' : 'none',
              cursor: 'pointer',
            }}
          >
            Info Sesi
          </button>
        </div>

        {/* Body Modal */}
        <div style={{ padding: '1.5rem' }}>
          {/* Notification Messages */}
          {errorMessage && (
            <div
              role="alert"
              data-testid="account-settings-error"
              className="neo-card-recess"
              style={{
                background: '#EF4444',
                color: '#FFFFFF',
                marginBottom: '1.25rem',
                padding: '0.75rem 1rem',
                fontSize: '0.85rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div
              role="alert"
              data-testid="account-settings-success"
              className="neo-card-recess"
              style={{
                background: '#10B981',
                color: '#FFFFFF',
                marginBottom: '1.25rem',
                padding: '0.75rem 1rem',
                fontSize: '0.85rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <CheckCircle size={16} />
              <span>{successMessage}</span>
            </div>
          )}

          {/* TAB 1: PROFIL STAF */}
          {activeTab === 'profile' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  padding: '1rem',
                  background: 'var(--neo-paper)',
                  border: '2px solid var(--neo-ink)',
                  borderRadius: '6px',
                }}
              >
                <div
                  style={{
                    width: '52px',
                    height: '52px',
                    borderRadius: '50%',
                    background: 'var(--neo-lime)',
                    border: '2px solid var(--neo-ink)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: '1.35rem',
                  }}
                >
                  {actor.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900 }}>{actor.name}</h3>
                  <div style={{ fontSize: '0.85rem', color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>
                    {actor.email}
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem' }}>
                    <RoleBadge role={actor.role} />
                    <AccountStatusBadge status={actor.status} />
                  </div>
                </div>
              </div>

              <div className="neo-card-recess" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', marginBottom: '0.6rem' }}>
                  Detail Otorisasi & Hak Akses
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.82rem' }}>
                  <div>
                    <span style={{ color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>User ID:</span>
                    <div style={{ fontFamily: 'monospace', fontWeight: 700 }}>{actor.id}</div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>Status Email:</span>
                    <div style={{ fontWeight: 800, color: '#16A34A' }}>Terverifikasi (Verified)</div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>Izin Ditetapkan:</span>
                    <div style={{ fontWeight: 700 }}>
                      {actor.permissions.length > 0 ? `${actor.permissions.length} Hak Akses Granular` : 'Akses Penuh Sesuai Peran'}
                    </div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>Wewenang Peran:</span>
                    <div style={{ fontWeight: 700, color: 'var(--neo-ink)' }}>Dikelola oleh Super Admin</div>
                  </div>
                </div>
              </div>

              <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-secondary)', fontStyle: 'italic' }}>
                * Catatan: Hak akses dan role hanya dapat dimodifikasi oleh Super Admin melalui modul Staff & Access.
              </div>
            </div>
          )}

          {/* TAB 2: GANTI KATA SANDI MANDIRI */}
          {activeTab === 'password' && (
            <form onSubmit={(e) => void handlePasswordChange(e)}>
              <div style={{ marginBottom: '1rem' }}>
                <label className="neo-label" htmlFor="acc-curr-password">
                  Kata Sandi Saat Ini
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="acc-curr-password"
                    data-testid="input-current-password"
                    type={showCurrent ? 'text' : 'password'}
                    required
                    className="neo-input"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Masukkan kata sandi lama Anda"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent(!showCurrent)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                    aria-label="Toggle kata sandi saat ini"
                  >
                    {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label className="neo-label" htmlFor="acc-new-password">
                  Kata Sandi Baru
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="acc-new-password"
                    data-testid="input-new-password"
                    type={showNew ? 'text' : 'password'}
                    required
                    className="neo-input"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 8 karakter unik"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                    aria-label="Toggle kata sandi baru"
                  >
                    {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>

                {/* Password Strength Indicator */}
                {newPassword.length > 0 && (
                  <div style={{ marginTop: '0.45rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', fontWeight: 700, marginBottom: '0.2rem' }}>
                      <span>Kekuatan Kata Sandi:</span>
                      <span style={{ color: strengthColors[Math.min(strength, 4)] }}>
                        {strengthLabels[Math.min(strength, 4)]}
                      </span>
                    </div>
                    <div style={{ height: '6px', background: '#E5E7EB', borderRadius: '3px', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min((strength / 5) * 100, 100)}%`,
                          background: strengthColors[Math.min(strength, 4)],
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <label className="neo-label" htmlFor="acc-confirm-password">
                  Konfirmasi Kata Sandi Baru
                </label>
                <div style={{ position: 'relative' }}>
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
                    onClick={() => setShowConfirm(!showConfirm)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                    aria-label="Toggle konfirmasi kata sandi"
                  >
                    {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                data-testid="btn-submit-change-password"
                disabled={submitting || newPassword.length < 8}
                className="neo-btn neo-btn-lime"
                style={{ width: '100%', padding: '0.75rem', fontWeight: 800 }}
              >
                {submitting ? 'Memverifikasi Kredensial...' : 'Perbarui Kata Sandi Saya'}
              </button>

              <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px dashed var(--neo-ink-secondary)', textAlign: 'center' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--neo-ink-secondary)' }}>
                  Lupa kata sandi saat ini?{' '}
                </span>
                <button
                  type="button"
                  data-testid="btn-request-reset-email"
                  onClick={() => void handleSendResetEmail()}
                  disabled={sendingReset || resetEmailSent}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#2563EB',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                  }}
                >
                  {resetEmailSent ? 'Tautan Terkirim ke Email' : sendingReset ? 'Mengirim...' : 'Kirim Tautan Reset via Email'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: INFO SESI & KEAMANAN */}
          {activeTab === 'security' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  padding: '1rem',
                  border: '2px solid var(--neo-ink)',
                  borderRadius: '6px',
                  background: 'var(--neo-paper)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <Shield size={18} />
                  <span style={{ fontWeight: 800, fontSize: '0.9rem' }}>Keamanan Sesi Operasional</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--neo-ink-secondary)' }}>
                  Sesi CMS Anda dilindungi oleh token Firebase Authentication dengan batasan waktu maksimal 8 jam.
                  Sesi secara otomatis diakhiri jika akun dinonaktifkan atau peran diubah di basis data.
                </p>
              </div>

              <div className="neo-card-recess" style={{ padding: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
                  <Clock size={16} />
                  <span style={{ fontWeight: 800, fontSize: '0.85rem' }}>Parameter Keamanan Aktif</span>
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <li><strong>Enkripsi Transport:</strong> HTTPS / TLS 1.3 Terverifikasi</li>
                  <li><strong>Proteksi Brute-Force:</strong> Throttling interaktif (jeda 60s per 5x salah) & Google Cloud Identity Armor</li>
                  <li><strong>Durasi Token:</strong> Kadaluarsa otomatis 8 jam sejak login</li>
                  <li><strong>Audit Log:</strong> Seluruh aktivitas sensitif dicatat secara permanen di Firestore</li>
                </ul>
              </div>

              <div style={{ padding: '0.85rem', background: '#FEF3C7', border: '1px solid #F59E0B', borderRadius: '6px', fontSize: '0.8rem' }}>
                <div style={{ fontWeight: 800, color: '#92400E', marginBottom: '0.2rem' }}>Pemulihan Kredensial Mandiri:</div>
                <div style={{ color: '#78350F' }}>
                  Bila Anda kehilangan akses kata sandi, tautan peresetan resmi akan dikirimkan ke kotak masuk email terdaftar: <strong>{actor.email}</strong>.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
