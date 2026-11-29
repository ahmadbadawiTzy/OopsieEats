import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OopsieEatsLogo } from '../components/OopsieEatsLogo';
import { InlineAlert, NeoModal } from '../components/NeoPrimitives';
import { CmsAuthError } from '../services/cmsRepository';

export const LoginPage: React.FC = () => {
  const { login, authError, service } = useAuth();
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((prev) => {
        if (prev <= 1) {
          setFailedAttempts(0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    setSubmitting(true);
    try {
      const ok = await login(email, password);
      if (ok) {
        setFailedAttempts(0);
      } else {
        setFailedAttempts((prev) => {
          const next = prev + 1;
          if (next >= 5) {
            setLockoutSeconds(60);
          }
          return next;
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    const targetEmail = forgotEmail.trim() || email.trim();
    if (!targetEmail) {
      setForgotError('Masukkan alamat email akun staf Anda.');
      return;
    }
    setForgotSending(true);
    try {
      await service.sendPasswordReset(targetEmail);
      setForgotSuccess(
        `Jika email ${targetEmail} terdaftar sebagai staf, tautan reset kata sandi telah dikirim. Periksa kotak masuk atau folder spam Anda.`,
      );
    } catch (err: unknown) {
      if (err instanceof CmsAuthError || err instanceof Error) {
        setForgotError(err.message);
      } else {
        setForgotError('Gagal mengirim email reset kata sandi.');
      }
    } finally {
      setForgotSending(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: 'var(--neo-canvas)',
      }}
    >
      <div className="neo-card" style={{ maxWidth: 460, width: '100%' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            marginBottom: 20,
            gap: 12,
          }}
        >
          <OopsieEatsLogo size={56} />
          <div className="neo-brand-box" style={{ width: '100%', marginBottom: 0, justifyContent: 'center' }}>
            <div>
              <h1 className="neo-brand-title" style={{ fontSize: '1.35rem' }}>
                OopsieEats Web CMS
              </h1>
              <p className="neo-brand-subtitle">
                Portal internal pengelola katalog makanan, artikel, dan akun
              </p>
            </div>
          </div>
        </div>

        <div className="neo-stack">
          {lockoutSeconds > 0 ? (
            <div data-testid="lockout-banner">
              <InlineAlert tone="error" title="Akses masuk dijeda sementara">
                Terlalu banyak percobaan gagal (5/5). Coba lagi dalam {lockoutSeconds} detik.
              </InlineAlert>
            </div>
          ) : authError ? (
            <div data-testid="auth-error-banner">
              <InlineAlert tone="error">
                <div>{authError}</div>
                {failedAttempts > 0 && (
                  <div style={{ fontSize: '0.8rem', marginTop: 4 }}>
                    Percobaan gagal: {failedAttempts}/5 sebelum jeda keamanan otomatis.
                  </div>
                )}
              </InlineAlert>
            </div>
          ) : null}

          <form className="neo-stack" onSubmit={(e) => void handleSubmit(e)}>
            <div className="neo-field">
              <label htmlFor="cms-email" className="neo-label">
                Email Staf
              </label>
              <input
                id="cms-email"
                data-testid="input-email"
                type="email"
                autoComplete="username"
                required
                className="neo-input"
                placeholder="nama.staf@oopsieeats.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="neo-field">
              <div className="neo-row-between" style={{ marginBottom: 4 }}>
                <label htmlFor="cms-password" className="neo-label" style={{ marginBottom: 0 }}>
                  Kata Sandi
                </label>
                <button
                  type="button"
                  data-testid="btn-open-forgot-modal"
                  onClick={() => {
                    setForgotEmail(email);
                    setForgotError(null);
                    setForgotSuccess(null);
                    setShowForgotModal(true);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--neo-cobalt)',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Lupa kata sandi?
                </button>
              </div>
              <div className="neo-row" style={{ flexWrap: 'nowrap' }}>
                <input
                  id="cms-password"
                  data-testid="input-password"
                  type={visible ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  className="neo-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="neo-btn"
                  aria-pressed={visible}
                  aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  onClick={() => setVisible((prev) => !prev)}
                >
                  {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              data-testid="btn-login-submit"
              disabled={submitting || lockoutSeconds > 0}
              className="neo-btn neo-btn-lime"
              style={{ width: '100%' }}
            >
              <Lock size={16} aria-hidden="true" />
              <span>
                {lockoutSeconds > 0
                  ? `Terkunci Sementara (${lockoutSeconds}d)`
                  : submitting
                    ? 'Memverifikasi Akses...'
                    : 'Masuk ke Web CMS'}
              </span>
            </button>
          </form>

          <p className="neo-help" style={{ textAlign: 'center', margin: 0 }}>
            Khusus akun staf internal OopsieEats. Pengguna aplikasi mobile tidak memiliki akses ke portal ini.
          </p>
        </div>
      </div>

      {/* Modal Lupa Kata Sandi */}
      <NeoModal
        open={showForgotModal}
        title="Reset Kata Sandi Staf"
        subtitle="Tautan resmi pemulihan akan dikirim ke email staf terdaftar."
        onClose={() => setShowForgotModal(false)}
        closeDisabled={forgotSending}
      >
        <div className="neo-stack">
          {forgotError && (
            <div data-testid="forgot-error-banner">
              <InlineAlert tone="error">{forgotError}</InlineAlert>
            </div>
          )}

          {forgotSuccess ? (
            <div className="neo-stack">
              <div data-testid="forgot-success-banner">
                <InlineAlert tone="success">{forgotSuccess}</InlineAlert>
              </div>
              <button
                type="button"
                data-testid="btn-done-forgot"
                onClick={() => setShowForgotModal(false)}
                className="neo-btn neo-btn-lime"
                style={{ width: '100%' }}
              >
                Kembali ke Halaman Masuk
              </button>
            </div>
          ) : (
            <form className="neo-stack" onSubmit={(e) => void handleForgotPassword(e)}>
              <div className="neo-field">
                <label htmlFor="forgot-email" className="neo-label">
                  Email Akun Staf
                </label>
                <input
                  id="forgot-email"
                  data-testid="input-forgot-email"
                  type="email"
                  required
                  className="neo-input"
                  placeholder="nama.staf@oopsieeats.com"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                />
              </div>

              <div className="neo-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  data-testid="btn-cancel-forgot"
                  disabled={forgotSending}
                  onClick={() => setShowForgotModal(false)}
                  className="neo-btn"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  data-testid="btn-submit-forgot"
                  disabled={forgotSending}
                  className="neo-btn neo-btn-lime"
                >
                  <Mail size={16} aria-hidden="true" />
                  <span>{forgotSending ? 'Mengirim...' : 'Kirim Tautan Reset'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </NeoModal>
    </div>
  );
};
