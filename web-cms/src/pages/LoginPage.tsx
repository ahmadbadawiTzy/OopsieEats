import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const LoginPage: React.FC = () => {
  const { login, authError } = useAuth();
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);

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
      <div className="neo-card" style={{ maxWidth: '460px', width: '100%' }}>
        <div className="neo-brand-box" style={{ marginBottom: '1.25rem' }}>
          <h1 className="neo-brand-title">OopsieEats Web CMS</h1>
          <p className="neo-brand-subtitle">Portal Staf & Manajemen Konten</p>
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
            <label htmlFor="cms-password" className="neo-label">
              Kata Sandi
            </label>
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
            <button type="button" aria-pressed={visible} onClick={() => setVisible(!visible)}>
              {visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            </button>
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
      </div>
    </div>
  );
};
