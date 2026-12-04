import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OopsieEatsLogo } from '../components/OopsieEatsLogo';
import { InlineAlert, NeoModal } from '../components/NeoPrimitives';
import { validateLoginCredentials } from '../core/security';
import { CmsAuthError } from '../services/cmsRepository';

const THROTTLE_STORAGE_KEY = 'oopsieeats_login_throttle';

interface ThrottleState {
  attempts: number;
  lockedUntilMs: number;
  strikes: number;
}

function readThrottleState(): ThrottleState {
  try {
    const raw = sessionStorage.getItem(THROTTLE_STORAGE_KEY);
    if (!raw) return { attempts: 0, lockedUntilMs: 0, strikes: 0 };
    const parsed = JSON.parse(raw) as Partial<ThrottleState>;
    return {
      attempts: typeof parsed.attempts === 'number' ? parsed.attempts : 0,
      lockedUntilMs: typeof parsed.lockedUntilMs === 'number' ? parsed.lockedUntilMs : 0,
      strikes: typeof parsed.strikes === 'number' ? parsed.strikes : 0,
    };
  } catch {
    return { attempts: 0, lockedUntilMs: 0, strikes: 0 };
  }
}

function writeThrottleState(state: ThrottleState): void {
  try {
    sessionStorage.setItem(THROTTLE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Abaikan jika sessionStorage dibatasi
  }
}

export const LoginPage: React.FC = () => {
  const { login, authError, service } = useAuth();
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(() => readThrottleState().attempts);
  const [strikes, setStrikes] = useState(() => readThrottleState().strikes);
  const [lockoutSeconds, setLockoutSeconds] = useState(() => {
    const remaining = Math.ceil((readThrottleState().lockedUntilMs - Date.now()) / 1000);
    return remaining > 0 ? remaining : 0;
  });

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
          writeThrottleState({ attempts: 0, lockedUntilMs: 0, strikes });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds, strikes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    setLocalError(null);

    const validationErr = validateLoginCredentials(email, password);
    if (validationErr) {
      setLocalError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      const ok = await login(email.trim(), password);
      if (ok) {
        setFailedAttempts(0);
        setStrikes(0);
        writeThrottleState({ attempts: 0, lockedUntilMs: 0, strikes: 0 });
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          const nextStrikes = strikes + 1;
          const cooldownSeconds = Math.min(30 * Math.pow(2, nextStrikes - 1), 120);
          const lockedUntilMs = Date.now() + cooldownSeconds * 1000;
          setStrikes(nextStrikes);
          setLockoutSeconds(cooldownSeconds);
          writeThrottleState({ attempts: nextAttempts, lockedUntilMs, strikes: nextStrikes });
        } else {
          writeThrottleState({ attempts: nextAttempts, lockedUntilMs: 0, strikes });
        }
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
    <div className="neo-login-shell">
      <div className="neo-card neo-login-card">
        <div className="neo-login-header">
          <OopsieEatsLogo size={52} />
          <div className="neo-login-brand">
            <h1 className="neo-login-brand-title">OopsieEats Web CMS</h1>
            <p className="neo-brand-subtitle">
              Portal internal pengelola katalog makanan, artikel, dan akun
            </p>
          </div>
        </div>

        <div className="neo-stack">
          {lockoutSeconds > 0 ? (
            <div data-testid="lockout-banner">
              <InlineAlert tone="error" title="Akses masuk dijeda sementara">
                Terlalu banyak percobaan gagal (5/5). Coba lagi dalam {lockoutSeconds} detik.
              </InlineAlert>
            </div>
          ) : (localError || authError) ? (
            <div data-testid="auth-error-banner">
              <InlineAlert tone="error">
                <div>{localError ?? authError}</div>
                {failedAttempts > 0 && !localError && (
                  <div className="neo-muted-sm" style={{ marginTop: 4 }}>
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
                maxLength={120}
                className="neo-input"
                placeholder="nama.staf@oopsieeats.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setLocalError(null);
                }}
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
                  className="neo-link-btn"
                  onClick={() => {
                    setForgotEmail(email);
                    setForgotError(null);
                    setForgotSuccess(null);
                    setShowForgotModal(true);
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
                  maxLength={128}
                  className="neo-input"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setLocalError(null);
                  }}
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

          <div className="neo-login-note">
            <ShieldCheck size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Khusus akun staf internal terverifikasi. Sesi aktif otomatis berakhir setelah 8 jam atau saat keluar sesi.
            </span>
          </div>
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
