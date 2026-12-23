import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { OopsieEatsLogo } from '../components/OopsieEatsLogo';
import { InlineAlert, NeoModal } from '../components/NeoPrimitives';
import { validateLoginCredentials } from '../core/security';
import { firstZodErrorMessage, passwordResetEmailSchema, totpOtpSchema } from '../core/validation';
import { CmsAuthError } from '../services/cmsRepository';

const THROTTLE_STORAGE_KEY = 'oopsieeats_login_throttle';
const RESET_COOLDOWN_SECONDS = 60;
const VERIFY_COOLDOWN_SECONDS = 60;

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
  const {
    login,
    loginWithGoogle,
    authError,
    authErrorCode,
    getLastAuthErrorCode,
    emailVerificationNeeded,
    mfaState,
    submitMfaCode,
    cancelMfaChallenge,
    service,
  } = useAuth();
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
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
  const [forgotCooldown, setForgotCooldown] = useState(0);

  const [resendingVerify, setResendingVerify] = useState(false);
  const [verifyCooldown, setVerifyCooldown] = useState(0);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [mfaOtp, setMfaOtp] = useState('');
  const [mfaLocalError, setMfaLocalError] = useState<string | null>(null);
  const rateLimitHandledRef = useRef(false);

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

  useEffect(() => {
    if (forgotCooldown <= 0) return;
    const timer = setInterval(() => {
      setForgotCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [forgotCooldown]);

  useEffect(() => {
    if (verifyCooldown <= 0) return;
    const timer = setInterval(() => {
      setVerifyCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [verifyCooldown]);

  useEffect(() => {
    if (!mfaState.isOpen) {
      setMfaOtp('');
      setMfaLocalError(null);
    }
  }, [mfaState.isOpen]);

  // Segera aktifkan jeda keamanan bila Firebase Authentication mengembalikan rate-limit server
  useEffect(() => {
    if (authErrorCode !== 'TOO_MANY_REQUESTS') {
      rateLimitHandledRef.current = false;
      return;
    }
    if (rateLimitHandledRef.current || lockoutSeconds > 0) return;
    rateLimitHandledRef.current = true;
    const nextStrikes = Math.max(strikes + 1, 1);
    const cooldownSeconds = Math.min(30 * Math.pow(2, nextStrikes - 1), 120);
    const lockedUntilMs = Date.now() + cooldownSeconds * 1000;
    setStrikes(nextStrikes);
    setFailedAttempts(5);
    setLockoutSeconds(cooldownSeconds);
    writeThrottleState({ attempts: 5, lockedUntilMs, strikes: nextStrikes });
  }, [authErrorCode, lockoutSeconds, strikes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutSeconds > 0) return;
    rateLimitHandledRef.current = false;
    setLocalError(null);
    setVerifyMessage(null);
    setVerifyError(null);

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
        // Jangan hitung sebagai kegagalan brute-force bila hanya menunggu verifikasi OTP MFA atau email belum terverifikasi
        const lastCode = getLastAuthErrorCode();
        if (
          mfaState.isOpen ||
          lastCode === 'MFA_CHALLENGE_REQUIRED' ||
          lastCode === 'EMAIL_NOT_VERIFIED'
        ) {
          return;
        }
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

  const handleGoogleSignIn = async () => {
    if (lockoutSeconds > 0 || submitting || googleSubmitting) return;
    rateLimitHandledRef.current = false;
    setLocalError(null);
    setVerifyMessage(null);
    setVerifyError(null);
    setGoogleSubmitting(true);
    try {
      const ok = await loginWithGoogle();
      if (ok) {
        setFailedAttempts(0);
        setStrikes(0);
        writeThrottleState({ attempts: 0, lockedUntilMs: 0, strikes: 0 });
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!service.resendVerificationEmail || resendingVerify || verifyCooldown > 0) return;
    setVerifyError(null);
    setVerifyMessage(null);
    setResendingVerify(true);
    try {
      await service.resendVerificationEmail(email.trim(), password);
      setVerifyCooldown(VERIFY_COOLDOWN_SECONDS);
      setVerifyMessage(
        'Tautan verifikasi email resmi telah dikirim. Buka kotak masuk Anda, klik tautan verifikasi, lalu masuk kembali.',
      );
    } catch (err: unknown) {
      setVerifyError(err instanceof Error ? err.message : 'Gagal mengirim ulang email verifikasi.');
    } finally {
      setResendingVerify(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaLocalError(null);
    const parsed = totpOtpSchema.safeParse(mfaOtp);
    if (!parsed.success) {
      setMfaLocalError(firstZodErrorMessage(parsed.error));
      return;
    }
    const ok = await submitMfaCode(parsed.data);
    if (ok) {
      setFailedAttempts(0);
      setStrikes(0);
      writeThrottleState({ attempts: 0, lockedUntilMs: 0, strikes: 0 });
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (forgotCooldown > 0) return;
    setForgotError(null);
    setForgotSuccess(null);
    const targetEmail = forgotEmail.trim() || email.trim();
    const parsedEmail = passwordResetEmailSchema.safeParse({ email: targetEmail });
    if (!parsedEmail.success) {
      setForgotError(firstZodErrorMessage(parsedEmail.error));
      return;
    }
    setForgotSending(true);
    try {
      await service.sendPasswordReset(parsedEmail.data.email);
      setForgotCooldown(RESET_COOLDOWN_SECONDS);
      setForgotSuccess(
        `Jika email ${parsedEmail.data.email} terdaftar sebagai staf, tautan reset kata sandi telah dikirim. Periksa kotak masuk atau folder spam Anda.`,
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

  const primaryMfaFactorLabel =
    mfaState.challenge?.hints?.[0]?.displayName || 'Aplikasi Autentikator (TOTP)';

  return (
    <div className="neo-login-shell" data-testid="login-split-shell">
      <a href="#cms-login-form" className="neo-skip-link">
        Lewati ke formulir masuk
      </a>

      {/* LEFT PANEL — BRANDING & EDITORIAL WORKSPACE */}
      <section
        className="neo-login-brand-panel"
        aria-label="Identitas OopsieEats CMS"
        data-testid="login-brand-panel"
      >
        <header className="neo-login-brand-top">
          <div className="neo-login-wordmark">
            <span className="neo-login-logo-mark">
              <OopsieEatsLogo size={38} />
            </span>
            <span className="neo-login-wordmark-row">
              <span className="neo-login-wordmark-name">OopsieEats</span>
              <span className="neo-login-wordmark-sep" aria-hidden="true" />
              <span className="neo-login-wordmark-cms">CMS</span>
            </span>
          </div>
        </header>

        <div className="neo-login-hero">
          <div className="neo-login-hero-copy">
            <h1 className="neo-login-headline">
              Satu meja kerja untuk nutrisi dan editorial OopsieEats
            </h1>
            <p className="neo-login-lead">
              Kelola katalog makanan, kalibrasi gizi, artikel, dan otorisasi staf dari satu ruang kendali.
            </p>
          </div>

          {/* Authentic Product Preview Specimen (Asymmetric Editorial Composition) */}
          <div className="neo-login-specimen" aria-hidden="true">
            <div className="neo-login-specimen-head">
              <span className="neo-login-specimen-context">
                <UtensilsCrossed size={14} />
                Katalog Nutrisi
              </span>
              <span className="neo-login-specimen-pill">Atwater Valid</span>
            </div>

            <div className="neo-login-specimen-primary">
              <div className="neo-login-food-row">
                <span className="neo-login-food-name">Nasi Merah &amp; Ayam Panggang</span>
                <span className="neo-login-food-kcal">
                  342<span className="neo-login-food-unit">kkal / 100g</span>
                </span>
              </div>

              <div className="neo-login-macro-track">
                <span className="neo-login-macro-seg is-carb" />
                <span className="neo-login-macro-seg is-protein" />
                <span className="neo-login-macro-seg is-fat" />
              </div>

              <div className="neo-login-macro-metrics">
                <div className="neo-login-macro-metric">
                  <span className="neo-login-macro-metric-label">
                    <i className="neo-login-swatch is-carb" />
                    Karbohidrat
                  </span>
                  <span className="neo-login-macro-metric-val">46,0 g</span>
                </div>
                <div className="neo-login-macro-metric">
                  <span className="neo-login-macro-metric-label">
                    <i className="neo-login-swatch is-protein" />
                    Protein
                  </span>
                  <span className="neo-login-macro-metric-val">28,4 g</span>
                </div>
                <div className="neo-login-macro-metric">
                  <span className="neo-login-macro-metric-label">
                    <i className="neo-login-swatch is-fat" />
                    Lemak
                  </span>
                  <span className="neo-login-macro-metric-val">5,2 g</span>
                </div>
              </div>
            </div>

            <div className="neo-login-specimen-split">
              <div className="neo-login-specimen-cell">
                <span className="neo-login-cell-kicker">
                  <BookOpen size={13} />
                  Studio Editorial
                </span>
                <span className="neo-login-cell-value">Panduan Porsi Seimbang</span>
                <span className="neo-login-cell-meta">
                  <i className="neo-login-status-dot" />
                  Siap terbit
                </span>
              </div>
              <div className="neo-login-specimen-cell">
                <span className="neo-login-cell-kicker">
                  <ShieldCheck size={13} />
                  Kontrol Akses
                </span>
                <span className="neo-login-cell-value">4 Peran RBAC</span>
                <span className="neo-login-cell-meta">Audit tercatat</span>
              </div>
            </div>
          </div>
        </div>

        <footer className="neo-login-brand-footer">
          <span>Portal Internal OopsieEats</span>
          <span>Sesi Terlindungi MFA</span>
        </footer>
      </section>

      {/* RIGHT PANEL — AUTHENTICATION FORM */}
      <main
        id="cms-login-form"
        className="neo-login-auth-panel"
        data-testid="login-auth-panel"
      >
        <div className="neo-login-auth-container">
          <div className="neo-login-card">
            <div className="neo-login-form-header">
              <h2 className="neo-login-form-title">Masuk ke ruang kerja</h2>
              <p className="neo-login-form-subtitle">
                Gunakan akun staf terverifikasi untuk melanjutkan sesi operasional.
              </p>
            </div>

            {lockoutSeconds > 0 ? (
              <div className="neo-login-feedback" data-testid="lockout-banner" role="alert">
                <InlineAlert tone="error" title="Akses masuk dijeda sementara">
                  Terlalu banyak percobaan gagal (5/5). Coba lagi dalam {lockoutSeconds} detik.
                </InlineAlert>
              </div>
            ) : emailVerificationNeeded ? (
              <div className="neo-login-feedback neo-stack-sm" data-testid="email-verification-banner" role="status">
                <InlineAlert tone="warning" title="Verifikasi Email Staf Diperlukan">
                  <div>{authError}</div>
                  {verifyMessage && (
                    <div style={{ marginTop: 6, fontWeight: 600 }}>{verifyMessage}</div>
                  )}
                  {verifyError && (
                    <div style={{ marginTop: 6 }}>{verifyError}</div>
                  )}
                  {service.resendVerificationEmail && (
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        data-testid="btn-resend-verification"
                        className="neo-btn neo-btn-sm neo-btn-lime"
                        disabled={resendingVerify || verifyCooldown > 0}
                        onClick={() => void handleResendVerification()}
                      >
                        {resendingVerify ? (
                          <Loader2 size={14} className="neo-spin" aria-hidden="true" />
                        ) : (
                          <Mail size={14} aria-hidden="true" />
                        )}
                        <span>
                          {resendingVerify
                            ? 'Mengirim Tautan...'
                            : verifyCooldown > 0
                              ? `Kirim Ulang (${verifyCooldown}d)`
                              : 'Kirim Ulang Email Verifikasi'}
                        </span>
                      </button>
                    </div>
                  )}
                </InlineAlert>
              </div>
            ) : (localError || authError) ? (
              <div className="neo-login-feedback" data-testid="auth-error-banner" role="alert">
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

            <form className="neo-login-form" onSubmit={(e) => void handleSubmit(e)}>
              <div>
                <label htmlFor="cms-email" className="neo-login-label">
                  Email Staf
                </label>
                <input
                  id="cms-email"
                  data-testid="input-email"
                  type="email"
                  autoComplete="username"
                  required
                  maxLength={120}
                  className="neo-input neo-login-input"
                  placeholder="nama.staf@oopsieeats.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setLocalError(null);
                  }}
                />
              </div>

              <div>
                <div className="neo-login-label-row">
                  <label htmlFor="cms-password" className="neo-login-label">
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
                <div className="neo-login-password-wrap">
                  <input
                    id="cms-password"
                    data-testid="input-password"
                    type={visible ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    maxLength={128}
                    className="neo-input neo-login-input"
                    placeholder="Masukkan kata sandi staf"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setLocalError(null);
                    }}
                  />
                  <button
                    type="button"
                    className="neo-login-eye-inline"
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
                disabled={submitting || googleSubmitting || lockoutSeconds > 0}
                className="neo-btn neo-btn-lime neo-login-submit-btn"
              >
                <span className="neo-login-btn-icon" aria-hidden="true">
                  {submitting ? <Loader2 size={16} className="neo-spin" /> : <Lock size={16} />}
                </span>
                <span>
                  {lockoutSeconds > 0
                    ? `Terkunci Sementara (${lockoutSeconds}d)`
                    : submitting
                      ? 'Memverifikasi Akses...'
                      : 'Masuk ke Web CMS'}
                </span>
              </button>
            </form>

            {service.loginWithGoogle && (
              <>
                <div className="neo-login-divider" aria-hidden="true">
                  <span>atau lanjutkan dengan</span>
                </div>
                <button
                  type="button"
                  data-testid="btn-google-login"
                  disabled={submitting || googleSubmitting || lockoutSeconds > 0}
                  className="neo-btn neo-btn-google neo-login-google-btn"
                  onClick={() => void handleGoogleSignIn()}
                >
                  <span className="neo-login-btn-icon" aria-hidden="true">
                    {googleSubmitting ? (
                      <Loader2 size={17} className="neo-spin" />
                    ) : (
                      <svg width="17" height="17" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4-3.1z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.94 6.72-4.94z"
                        />
                      </svg>
                    )}
                  </span>
                  <span>{googleSubmitting ? 'Menghubungkan ke Google...' : 'Masuk dengan Google (Staf CMS)'}</span>
                </button>
              </>
            )}
          </div>

          <div className="neo-login-note">
            <ShieldCheck size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Khusus akun staf internal terverifikasi. Sesi aktif berakhir otomatis setelah 8 jam, 30 menit tidak aktif, atau saat keluar.
            </span>
          </div>
        </div>
      </main>

      {/* Modal Tantangan MFA (TOTP 6-Digit) */}
      <NeoModal
        open={mfaState.isOpen}
        title="Verifikasi 2 Faktor (MFA)"
        subtitle="Masukkan kode 6 digit dari aplikasi autentikator Anda untuk menyelesaikan login."
        onClose={cancelMfaChallenge}
        closeDisabled={mfaState.submitting}
      >
        <form className="neo-stack" onSubmit={(e) => void handleMfaSubmit(e)}>
          <div className="neo-login-mfa-hint">
            <ShieldCheck size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{primaryMfaFactorLabel}</span>
          </div>

          {(mfaLocalError || mfaState.error) && (
            <div data-testid="mfa-error-banner" role="alert">
              <InlineAlert tone="error">{mfaLocalError ?? mfaState.error}</InlineAlert>
            </div>
          )}

          <div className="neo-field">
            <label htmlFor="mfa-otp-input" className="neo-label">
              Kode Autentikator (6 Digit)
            </label>
            <input
              id="mfa-otp-input"
              data-testid="input-mfa-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              className="neo-input neo-mono neo-otp-input"
              placeholder="000000"
              value={mfaOtp}
              onChange={(e) => {
                setMfaOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                setMfaLocalError(null);
              }}
            />
          </div>

          <div className="neo-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              data-testid="btn-cancel-mfa"
              disabled={mfaState.submitting}
              onClick={cancelMfaChallenge}
              className="neo-btn"
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="btn-submit-mfa"
              disabled={mfaState.submitting || mfaOtp.length !== 6}
              className="neo-btn neo-btn-lime"
            >
              {mfaState.submitting ? (
                <Loader2 size={16} className="neo-spin" aria-hidden="true" />
              ) : (
                <KeyRound size={16} aria-hidden="true" />
              )}
              <span>{mfaState.submitting ? 'Memverifikasi...' : 'Verifikasi & Masuk'}</span>
            </button>
          </div>
        </form>
      </NeoModal>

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
            <div data-testid="forgot-error-banner" role="alert">
              <InlineAlert tone="error">{forgotError}</InlineAlert>
            </div>
          )}

          {forgotSuccess ? (
            <div className="neo-stack">
              <div data-testid="forgot-success-banner" role="status">
                <InlineAlert tone="success">{forgotSuccess}</InlineAlert>
              </div>
              <button
                type="button"
                data-testid="btn-done-forgot"
                onClick={() => setShowForgotModal(false)}
                className="neo-btn neo-btn-lime neo-login-submit-btn"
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
                  maxLength={120}
                  className="neo-input neo-login-input"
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
                  disabled={forgotSending || forgotCooldown > 0}
                  className="neo-btn neo-btn-lime"
                >
                  {forgotSending ? (
                    <Loader2 size={16} className="neo-spin" aria-hidden="true" />
                  ) : (
                    <Mail size={16} aria-hidden="true" />
                  )}
                  <span>
                    {forgotSending
                      ? 'Mengirim...'
                      : forgotCooldown > 0
                        ? `Tunggu (${forgotCooldown}d)`
                        : 'Kirim Tautan Reset'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </NeoModal>
    </div>
  );
};
