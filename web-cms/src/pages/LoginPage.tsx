import React, { useState } from 'react';
import { Lock, Mail, AlertCircle, CheckCircle, X, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OopsieEatsLogo } from '../components/OopsieEatsLogo';
import { CmsAuthError } from '../services/cmsRepository';

export const LoginPage: React.FC = () => {
  const { login, authError, service } = useAuth();
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

  // State untuk dialog lupa kata sandi
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);

  React.useEffect(() => {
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
      setForgotError('Harap masukkan alamat email akun staf Anda.');
      return;
    }
    setForgotSending(true);
    try {
      await service.sendPasswordReset(targetEmail);
      setForgotSuccess(
        `Tautan peresetan kata sandi telah dikirimkan ke ${targetEmail}. Silakan periksa kotak masuk atau spam email Anda.`
      );
    } catch (err: unknown) {
      if (err instanceof CmsAuthError) {
        setForgotError(err.message);
      } else if (err instanceof Error) {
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
        padding: '1.5rem',
        background: 'var(--neo-canvas)',
      }}
    >
      <div className="neo-card" style={{ maxWidth: '460px', width: '100%', border: '3px solid var(--neo-ink)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', marginBottom: '1.25rem' }}>
          <div style={{ marginBottom: '0.75rem' }}>
            <OopsieEatsLogo size={64} />
          </div>
          <div className="neo-brand-box" style={{ width: '100%', padding: '0.75rem' }}>
            <h1 className="neo-brand-title" style={{ fontSize: '1.5rem', marginBottom: '0.2rem' }}>OopsieEats Web CMS</h1>
            <p className="neo-brand-subtitle" style={{ fontSize: '0.85rem' }}>Portal Staf, Manajemen Konten & Operasional</p>
          </div>
        </div>

        {lockoutSeconds > 0 ? (
          <div
            role="alert"
            data-testid="lockout-banner"
            className="neo-card-recess"
            style={{
              background: '#DC2626',
              color: '#FFFFFF',
              marginBottom: '1rem',
              fontWeight: 800,
              fontSize: '0.85rem',
              padding: '0.75rem',
            }}
          >
            <span>
              Terlalu banyak percobaan gagal (5/5). Akses masuk dijeda selama {lockoutSeconds} detik demi keamanan.
            </span>
          </div>
        ) : authError ? (
          <div
            role="alert"
            data-testid="auth-error-banner"
            className="neo-card-recess"
            style={{
              background: 'var(--neo-alert)',
              color: '#FFFFFF',
              marginBottom: '1rem',
              fontWeight: 800,
              fontSize: '0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            <span>{authError}</span>
            {failedAttempts > 0 && (
              <span style={{ fontSize: '0.75rem', opacity: 0.9 }}>
                Percobaan gagal: {failedAttempts}/5 sebelum sistem menjeda akses sementara.
              </span>
            )}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div style={{ marginBottom: '0.9rem' }}>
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

          <div style={{ marginBottom: '1.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label htmlFor="cms-password" className="neo-label" style={{ marginBottom: '0.2rem' }}>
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
                  color: '#2563EB',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Lupa kata sandi?
              </button>
            </div>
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
            <div style={{ marginTop: '0.35rem', textAlign: 'right' }}>
              <button
                type="button"
                aria-pressed={visible}
                onClick={() => setVisible(!visible)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: 'var(--neo-ink-secondary)',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                }}
              >
                {visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
              </button>
            </div>
          </div>

          <button
            type="submit"
            data-testid="btn-login-submit"
            disabled={submitting || lockoutSeconds > 0}
            className="neo-btn neo-btn-lime"
            style={{ width: '100%', padding: '0.75rem' }}
          >
            <Lock size={16} />
            <span>
              {lockoutSeconds > 0
                ? `Terkunci Sementara (${lockoutSeconds}d)`
                : submitting
                  ? 'Memverifikasi Otorisasi...'
                  : 'Masuk ke Web CMS'}
            </span>
          </button>
        </form>

        <div style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.75rem', color: 'var(--neo-ink-secondary)' }}>
          Dilindungi oleh Firebase Authentication & RBAC Policy OopsieEats
        </div>
      </div>

      {/* Modal Lupa Kata Sandi */}
      {showForgotModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-dialog-title"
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
            if (e.target === e.currentTarget && !forgotSending) setShowForgotModal(false);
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
                <h2 id="forgot-dialog-title" style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900 }}>
                  Reset Kata Sandi Staf
                </h2>
              </div>
              <button
                type="button"
                data-testid="btn-close-forgot-modal"
                disabled={forgotSending}
                onClick={() => setShowForgotModal(false)}
                style={{
                  background: 'transparent',
                  border: '2px solid var(--neo-ink)',
                  borderRadius: '6px',
                  padding: '0.35rem',
                  cursor: forgotSending ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.5rem' }}>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--neo-ink)', lineHeight: 1.5, marginBottom: '1rem' }}>
                Masukkan alamat email akun staf Anda. Tautan resmi untuk mengatur ulang kata sandi akan dikirimkan ke kotak masuk Anda.
              </p>

              {forgotError && (
                <div
                  role="alert"
                  data-testid="forgot-error-banner"
                  className="neo-card-recess"
                  style={{
                    background: '#EF4444',
                    color: '#FFFFFF',
                    marginBottom: '1rem',
                    padding: '0.65rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <AlertCircle size={16} />
                  <span>{forgotError}</span>
                </div>
              )}

              {forgotSuccess ? (
                <div>
                  <div
                    role="alert"
                    data-testid="forgot-success-banner"
                    className="neo-card-recess"
                    style={{
                      background: '#10B981',
                      color: '#FFFFFF',
                      marginBottom: '1.25rem',
                      padding: '0.75rem',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.5rem',
                    }}
                  >
                    <CheckCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>{forgotSuccess}</span>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-done-forgot"
                    onClick={() => setShowForgotModal(false)}
                    className="neo-btn neo-btn-lime"
                    style={{ width: '100%', padding: '0.65rem', fontWeight: 800 }}
                  >
                    Kembali ke Halaman Masuk
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void handleForgotPassword(e)}>
                  <div style={{ marginBottom: '1.25rem' }}>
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

                  <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      data-testid="btn-cancel-forgot"
                      disabled={forgotSending}
                      onClick={() => setShowForgotModal(false)}
                      className="neo-btn"
                      style={{ padding: '0.6rem 1rem', fontWeight: 700, background: 'var(--neo-paper)' }}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      data-testid="btn-submit-forgot"
                      disabled={forgotSending}
                      className="neo-btn neo-btn-lime"
                      style={{
                        padding: '0.6rem 1.25rem',
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                      }}
                    >
                      <Mail size={16} />
                      <span>{forgotSending ? 'Mengirim...' : 'Kirim Tautan Reset'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
