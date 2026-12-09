import React, { useEffect, useState } from 'react';
import { Clock, Eye, EyeOff, KeyRound, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatWibDateTime } from '../core/security';
import { changePasswordSchema, firstZodErrorMessage, totpOtpSchema } from '../core/validation';
import { CmsAuthError } from '../services/cmsRepository';
import { CmsSessionInfo, TotpEnrollmentDraft } from '../types/models';
import { AccountStatusBadge, RoleBadge, UserAvatar } from './NeoComponents';
import { InlineAlert, NeoModal } from './NeoPrimitives';

interface AccountSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AccountSettingsModal: React.FC<AccountSettingsModalProps> = ({ isOpen, onClose }) => {
  const { actor, service, handleServiceError } = useAuth();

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

  const [totpDraft, setTotpDraft] = useState<TotpEnrollmentDraft | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  const refreshSessionInfo = () => {
    service
      .getSessionInfo?.()
      .then((info) => setSessionInfo(info))
      .catch(() => setSessionInfo(null));
  };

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
      setTotpDraft(null);
      setTotpCode('');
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

  const isPrivilegedAdmin = actor.role === 'super_admin' || actor.role === 'admin';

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

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      setErrorMessage(firstZodErrorMessage(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      await service.changePassword(actor, parsed.data.currentPassword, parsed.data.newPassword);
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

  const handleStartTotpEnroll = async () => {
    if (!service.startTotpMfaEnrollment) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setMfaBusy(true);
    try {
      const draft = await service.startTotpMfaEnrollment();
      setTotpDraft(draft);
      setTotpCode('');
    } catch (err: unknown) {
      if (err instanceof CmsAuthError && err.code === 'REAUTH_REQUIRED') {
        handleServiceError(err, handleStartTotpEnroll);
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Gagal memulai aktivasi TOTP MFA.');
      }
    } finally {
      setMfaBusy(false);
    }
  };

  const handleFinalizeTotpEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!service.finalizeTotpMfaEnrollment) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    const parsedOtp = totpOtpSchema.safeParse(totpCode);
    if (!parsedOtp.success) {
      setErrorMessage(firstZodErrorMessage(parsedOtp.error));
      return;
    }
    setMfaBusy(true);
    try {
      await service.finalizeTotpMfaEnrollment(parsedOtp.data);
      setTotpDraft(null);
      setTotpCode('');
      setSuccessMessage('Autentikasi 2 faktor (TOTP Authenticator) berhasil diaktifkan.');
      refreshSessionInfo();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menyelesaikan aktivasi TOTP MFA.');
    } finally {
      setMfaBusy(false);
    }
  };

  const handleUnenrollMfa = async (factorUid: string) => {
    if (!service.unenrollMfaFactor) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setMfaBusy(true);
    try {
      await service.unenrollMfaFactor(factorUid);
      setSuccessMessage('Faktor autentikasi 2 faktor telah dinonaktifkan.');
      refreshSessionInfo();
    } catch (err: unknown) {
      if (err instanceof CmsAuthError && err.code === 'REAUTH_REQUIRED') {
        handleServiceError(err, () => handleUnenrollMfa(factorUid));
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Gagal menonaktifkan faktor MFA.');
      }
    } finally {
      setMfaBusy(false);
    }
  };

  const enrolledFactors = sessionInfo?.mfaEnrolledFactors ?? [];

  return (
    <NeoModal
      open={isOpen}
      title="Pengaturan Akun & Keamanan"
      subtitle="Kelola profil staf, kata sandi mandiri, dan status sesi aktif."
      onClose={onClose}
      closeDisabled={submitting || mfaBusy}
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
              <UserAvatar name={actor.name} size="lg" />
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
                  maxLength={128}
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
                  maxLength={128}
                  className="neo-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter (hindari kata sandi umum)"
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
                  maxLength={128}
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
                  <div className="neo-help" style={{ marginTop: 0 }}>Batas Sesi (Maks 8 Jam / Idle 30 Menit)</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.expiresAtIso
                      ? `${formatWibDateTime(sessionInfo.expiresAtIso)} (${sessionInfo.remainingMinutes ?? 0} menit lagi)`
                      : 'Maksimal 8 jam sejak masuk'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Penyimpanan Sesi</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.persistenceMode === 'session'
                      ? 'Sesi tab browser (bertahan saat refresh, otomatis bersih saat tab ditutup)'
                      : 'Memori browser (otomatis bersih saat tab ditutup)'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Autentikasi 2 Faktor (MFA)</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.mfaSupported
                      ? `Aktif (${enrolledFactors.length > 0 ? `${enrolledFactors.length} faktor` : 'terverifikasi sesi ini'})`
                      : 'Belum aktif (perlu Identity Platform TOTP)'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Firebase App Check</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.appCheckEnabled ? 'Aktif (reCAPTCHA attestation)' : 'Belum dikonfigurasi di env'}
                  </div>
                </div>
                <div>
                  <div className="neo-help" style={{ marginTop: 0 }}>Rotasi Token Aktif</div>
                  <div style={{ fontWeight: 600 }}>
                    {sessionInfo?.tokenExpiresAtIso
                      ? `Refresh otomatis hingga ${formatWibDateTime(sessionInfo.tokenExpiresAtIso)}`
                      : 'Force-refresh otomatis setiap 15 menit'}
                  </div>
                </div>
              </div>
            </div>

            {isPrivilegedAdmin && service.startTotpMfaEnrollment && (
              <div className="neo-card-recess neo-stack-sm" data-testid="mfa-management-section">
                <div className="neo-row-between">
                  <div className="neo-row">
                    <KeyRound size={16} aria-hidden="true" />
                    <strong style={{ fontSize: '0.9rem' }}>Kelola TOTP MFA Administrator</strong>
                  </div>
                  {sessionInfo?.mfaEnforced && (
                    <span className="neo-badge neo-badge-lime">Wajib Kebijakan</span>
                  )}
                </div>

                {enrolledFactors.length > 0 ? (
                  <div className="neo-stack-sm">
                    {enrolledFactors.map((f) => (
                      <div key={f.uid} className="neo-row-between" style={{ fontSize: '0.82rem' }}>
                        <span>{f.displayName || 'TOTP Authenticator'} ({f.factorId})</span>
                        {!sessionInfo?.mfaEnforced && service.unenrollMfaFactor && (
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm neo-btn-alert"
                            disabled={mfaBusy}
                            onClick={() => void handleUnenrollMfa(f.uid)}
                          >
                            Nonaktifkan
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : totpDraft ? (
                  <form className="neo-stack-sm" onSubmit={(e) => void handleFinalizeTotpEnroll(e)}>
                    <div style={{ fontSize: '0.82rem', color: 'var(--neo-ink-secondary)' }}>
                      Masukkan kunci rahasia TOTP berikut ke aplikasi autentikator (Google Authenticator / Authy), lalu konfirmasi kode 6 digit:
                    </div>
                    <div className="neo-mono" style={{ fontWeight: 700, fontSize: '0.85rem', wordBreak: 'break-all' }}>
                      {totpDraft.secretKey}
                    </div>
                    <div className="neo-row" style={{ flexWrap: 'nowrap' }}>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        data-testid="input-enroll-totp-code"
                        className="neo-input neo-mono"
                        placeholder="Kode 6 digit"
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        required
                      />
                      <button
                        type="submit"
                        data-testid="btn-confirm-totp-enroll"
                        className="neo-btn neo-btn-sm neo-btn-lime"
                        disabled={mfaBusy || totpCode.length !== 6}
                      >
                        {mfaBusy ? 'Menyimpan...' : 'Aktifkan'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="neo-row-between" style={{ fontSize: '0.82rem' }}>
                    <span style={{ color: 'var(--neo-ink-secondary)' }}>
                      Direkomendasikan untuk seluruh akun Admin & Super Admin.
                    </span>
                    <button
                      type="button"
                      data-testid="btn-start-totp-enroll"
                      className="neo-btn neo-btn-sm neo-btn-lime"
                      disabled={mfaBusy}
                      onClick={() => void handleStartTotpEnroll()}
                    >
                      {mfaBusy ? 'Mempersiapkan...' : 'Aktifkan TOTP MFA'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="neo-card-recess">
              <div className="neo-row" style={{ marginBottom: 6 }}>
                <Clock size={16} aria-hidden="true" />
                <strong style={{ fontSize: '0.9rem' }}>Perlindungan yang Berlaku</strong>
              </div>
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <li>Jeda otomatis di halaman masuk setelah 5 percobaan gagal berturut-turut, didukung pembatasan Firebase Auth.</li>
                <li>Tindakan sensitif (tangguhkan pengguna, ubah peran staf, atau ubah konfigurasi CMS) meminta konfirmasi kata sandi ulang setelah 5 menit.</li>
                <li>Token autentikasi disegarkan paksa berkala (15 menit) dan divalidasi ulang saat tab kembali aktif.</li>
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
