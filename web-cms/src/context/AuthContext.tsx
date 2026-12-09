import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { canAccessCms, hasPermission } from '../core/rbac';
import { CmsAuthError, CmsDataService } from '../services/cmsRepository';
import { CmsUserRecord, MfaChallengeInfo } from '../types/models';
import { PermissionKey } from '../types/rbac';

export type CmsModuleKey =
  | 'dashboard'
  | 'users'
  | 'foods'
  | 'content'
  | 'media'
  | 'staff';

const VALID_MODULES: readonly CmsModuleKey[] = [
  'dashboard',
  'users',
  'foods',
  'content',
  'media',
  'staff',
];

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface CmsToast {
  id: number;
  tone: ToastTone;
  message: string;
}

export interface ReauthModalState {
  isOpen: boolean;
  reason: string;
  error: string | null;
  submitting: boolean;
}

export interface MfaModalState {
  isOpen: boolean;
  challenge: MfaChallengeInfo | null;
  error: string | null;
  submitting: boolean;
}

interface AuthContextValue {
  actor: CmsUserRecord | null;
  authInitializing: boolean;
  authError: string | null;
  authErrorCode: string | null;
  getLastAuthErrorCode: () => string | null;
  emailVerificationNeeded: boolean;
  mfaState: MfaModalState;
  activeModule: CmsModuleKey;
  moduleFilter: string | null;
  pendingHashModule: CmsModuleKey | null;
  clearPendingHashModule: () => void;
  toast: CmsToast | null;
  isDirty: boolean;
  reauthState: ReauthModalState;
  service: CmsDataService;
  setActiveModule: (mod: CmsModuleKey) => void;
  navigateWithFilter: (mod: CmsModuleKey, filter?: string | null) => void;
  clearModuleFilter: () => void;
  showToast: (tone: ToastTone, message: string) => void;
  clearToast: () => void;
  setIsDirty: (dirty: boolean) => void;
  login: (email: string, password: string) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  submitMfaCode: (otpCode: string, factorUid?: string) => Promise<boolean>;
  cancelMfaChallenge: () => void;
  logout: () => Promise<void>;
  handleServiceError: (err: unknown, retryAction?: () => Promise<void>) => void;
  submitReauth: (password: string) => Promise<void>;
  submitGoogleReauth: () => Promise<void>;
  cancelReauth: () => void;
  checkPermission: (perm: PermissionKey) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function parseModuleFromHash(): CmsModuleKey | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0] as CmsModuleKey;
  return VALID_MODULES.includes(raw) ? raw : null;
}

export const AuthProvider: React.FC<{
  service: CmsDataService;
  initialActor?: CmsUserRecord | null;
  children: React.ReactNode;
}> = ({ service, initialActor = null, children }) => {
  const [actor, setActor] = useState<CmsUserRecord | null>(() => {
    if (initialActor) {
      service.setCurrentActor(initialActor);
      return initialActor;
    }
    return service.getCurrentActor();
  });
  const [authInitializing, setAuthInitializing] = useState<boolean>(() =>
    Boolean(!initialActor && !service.getCurrentActor() && service.restoreSession),
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const lastAuthErrorCodeRef = useRef<string | null>(null);
  const getLastAuthErrorCode = useCallback(() => lastAuthErrorCodeRef.current, []);
  const setAuthErrorCodeTracked = useCallback((code: string | null) => {
    lastAuthErrorCodeRef.current = code;
    setAuthErrorCode(code);
  }, []);
  const [emailVerificationNeeded, setEmailVerificationNeeded] = useState(false);
  const [mfaState, setMfaState] = useState<MfaModalState>({
    isOpen: false,
    challenge: null,
    error: null,
    submitting: false,
  });
  const [activeModule, setActiveModuleState] = useState<CmsModuleKey>(() => parseModuleFromHash() ?? 'dashboard');
  const [pendingHashModule, setPendingHashModule] = useState<CmsModuleKey | null>(null);
  const clearPendingHashModule = useCallback(() => setPendingHashModule(null), []);
  const [moduleFilter, setModuleFilter] = useState<string | null>(null);
  const [toast, setToast] = useState<CmsToast | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [reauthState, setReauthState] = useState<ReauthModalState>({
    isOpen: false,
    reason: '',
    error: null,
    submitting: false,
  });

  const pendingReauthActionRef = useRef<(() => Promise<void>) | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((tone: ToastTone, message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast({ id: Date.now(), tone, message });
    if (tone !== 'error') {
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
      }, 5000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Pulihkan sesi autentikasi Firebase (browserSessionPersistence) saat halaman dimuat / di-refresh
  useEffect(() => {
    if (initialActor || service.getCurrentActor() || !service.restoreSession) {
      setAuthInitializing(false);
      return;
    }
    let cancelled = false;
    setAuthInitializing(true);
    service
      .restoreSession()
      .then((restored) => {
        if (cancelled) return;
        if (restored) {
          setActor(restored);
          setAuthError(null);
          setAuthErrorCodeTracked(null);
          setEmailVerificationNeeded(false);
          setIsDirty(false);
        } else {
          setActor(null);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setActor(null);
        if (err instanceof CmsAuthError) {
          setAuthError(err.message);
          setAuthErrorCodeTracked(err.code);
          if (err.code === 'EMAIL_NOT_VERIFIED') {
            setEmailVerificationNeeded(true);
          }
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAuthInitializing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [initialActor, service, setAuthErrorCodeTracked]);

  useEffect(() => service.onSessionExpired?.(() => {
    setActor(null);
    setIsDirty(false);
    setAuthError('Sesi telah berakhir. Silakan masuk kembali.');
    setAuthErrorCodeTracked('SESSION_EXPIRED');
    showToast('warning', 'Sesi telah berakhir. Silakan masuk kembali.');
  }), [service, showToast, setAuthErrorCodeTracked]);

  // Pantau aktivitas pengguna (idle timeout) & revalidasi sesi saat tab kembali aktif
  useEffect(() => {
    if (!actor || typeof window === 'undefined' || typeof document === 'undefined') return;
    const onActivity = () => {
      service.recordUserActivity?.();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void service.validateActiveSession?.();
      }
    };
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    window.addEventListener('scroll', onActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('scroll', onActivity);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [actor, service]);

  // Sinkronisasi ringan URL hash agar tombol Back/Forward browser bekerja
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      const next = parseModuleFromHash();
      if (!next || next === activeModule) return;
      if (actor && isDirty) {
        window.history.replaceState(null, '', `#${activeModule}`);
        setPendingHashModule(next);
        return;
      }
      setModuleFilter(null);
      setActiveModuleState(next);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [activeModule, actor, isDirty]);

  // Peringatkan pengguna sebelum menutup tab jika ada perubahan belum disimpan
  useEffect(() => {
    if (typeof window === 'undefined' || !isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const setActiveModule = useCallback((mod: CmsModuleKey) => {
    setPendingHashModule(null);
    setActiveModuleState(mod);
    setModuleFilter(null);
    if (typeof window !== 'undefined' && window.location.hash !== `#${mod}`) {
      try {
        window.history.replaceState(null, '', `#${mod}`);
      } catch {
        // Abaikan jika environment test membatasi history API
      }
    }
  }, []);

  const navigateWithFilter = useCallback((mod: CmsModuleKey, filter: string | null = null) => {
    setActiveModuleState(mod);
    setModuleFilter(filter);
    if (typeof window !== 'undefined' && window.location.hash !== `#${mod}`) {
      try {
        window.history.replaceState(null, '', `#${mod}`);
      } catch {
        // Abaikan jika environment test membatasi history API
      }
    }
  }, []);

  const clearModuleFilter = useCallback(() => {
    setModuleFilter(null);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    setAuthErrorCodeTracked(null);
    setEmailVerificationNeeded(false);
    setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
    clearToast();
    try {
      const user = await service.loginStaff(email, password);
      setActor(user);
      setIsDirty(false);
      setActiveModule('dashboard');
      return true;
    } catch (err: unknown) {
      setActor(null);
      if (err instanceof CmsAuthError && err.code === 'MFA_CHALLENGE_REQUIRED' && err.mfaChallenge) {
        setAuthErrorCodeTracked('MFA_CHALLENGE_REQUIRED');
        setMfaState({
          isOpen: true,
          challenge: err.mfaChallenge,
          error: null,
          submitting: false,
        });
        return false;
      }
      if (err instanceof CmsAuthError && err.code === 'EMAIL_NOT_VERIFIED') {
        setAuthError(err.message);
        setAuthErrorCodeTracked('EMAIL_NOT_VERIFIED');
        setEmailVerificationNeeded(true);
        return false;
      }
      if (err instanceof CmsAuthError && err.code === 'TOO_MANY_REQUESTS') {
        setAuthError(err.message);
        setAuthErrorCodeTracked('TOO_MANY_REQUESTS');
      } else {
        setAuthError('Email atau kata sandi salah, atau akses tidak tersedia.');
        setAuthErrorCodeTracked('INVALID_CREDENTIALS');
      }
      return false;
    }
  }, [service, clearToast, setActiveModule, setAuthErrorCodeTracked]);

  const loginWithGoogle = useCallback(async (): Promise<boolean> => {
    if (!service.loginWithGoogle) {
      setAuthError('Masuk dengan Google tidak tersedia pada mode layanan ini.');
      setAuthErrorCodeTracked('GOOGLE_UNAVAILABLE');
      return false;
    }
    setAuthError(null);
    setAuthErrorCodeTracked(null);
    setEmailVerificationNeeded(false);
    setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
    clearToast();
    try {
      const user = await service.loginWithGoogle();
      setActor(user);
      setIsDirty(false);
      setActiveModule('dashboard');
      return true;
    } catch (err: unknown) {
      setActor(null);
      if (err instanceof CmsAuthError && err.code === 'MFA_CHALLENGE_REQUIRED' && err.mfaChallenge) {
        setAuthErrorCodeTracked('MFA_CHALLENGE_REQUIRED');
        setMfaState({
          isOpen: true,
          challenge: err.mfaChallenge,
          error: null,
          submitting: false,
        });
        return false;
      }
      if (err instanceof CmsAuthError && err.code === 'GOOGLE_POPUP_CANCELLED') {
        setAuthErrorCodeTracked('GOOGLE_POPUP_CANCELLED');
        return false;
      }
      if (err instanceof CmsAuthError && err.code === 'EMAIL_NOT_VERIFIED') {
        setAuthError(err.message);
        setAuthErrorCodeTracked('EMAIL_NOT_VERIFIED');
        setEmailVerificationNeeded(true);
        return false;
      }
      if (err instanceof CmsAuthError) {
        setAuthError(err.message);
        setAuthErrorCodeTracked(err.code);
      } else {
        setAuthError('Gagal masuk dengan Google atau akun tidak memiliki akses CMS.');
        setAuthErrorCodeTracked('GOOGLE_SIGN_IN_FAILED');
      }
      return false;
    }
  }, [service, clearToast, setActiveModule, setAuthErrorCodeTracked]);

  const submitMfaCode = useCallback(async (otpCode: string, factorUid?: string): Promise<boolean> => {
    if (!service.resolveMfaSignIn) {
      setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
      return false;
    }
    setMfaState((prev) => ({ ...prev, submitting: true, error: null }));
    try {
      const user = await service.resolveMfaSignIn(otpCode, factorUid);
      setActor(user);
      setIsDirty(false);
      setAuthError(null);
      setAuthErrorCodeTracked(null);
      setEmailVerificationNeeded(false);
      setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
      setActiveModule('dashboard');
      return true;
    } catch (err: unknown) {
      if (err instanceof CmsAuthError && err.code === 'INVALID_OTP') {
        setMfaState((prev) => ({ ...prev, submitting: false, error: err.message }));
        return false;
      }
      if (err instanceof CmsAuthError && err.code === 'EMAIL_NOT_VERIFIED') {
        setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
        setAuthError(err.message);
        setAuthErrorCodeTracked('EMAIL_NOT_VERIFIED');
        setEmailVerificationNeeded(true);
        return false;
      }
      const msg = err instanceof Error ? err.message : 'Verifikasi MFA gagal.';
      setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
      setAuthError(msg);
      setAuthErrorCodeTracked(err instanceof CmsAuthError ? err.code : 'MFA_FAILED');
      return false;
    }
  }, [service, setActiveModule, setAuthErrorCodeTracked]);

  const cancelMfaChallenge = useCallback(() => {
    service.cancelMfaSignIn?.();
    setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
    setAuthErrorCodeTracked(null);
  }, [service, setAuthErrorCodeTracked]);

  const logout = useCallback(async (): Promise<void> => {
    await service.logoutStaff();
    setActor(null);
    setAuthError(null);
    setAuthErrorCodeTracked(null);
    setEmailVerificationNeeded(false);
    setMfaState({ isOpen: false, challenge: null, error: null, submitting: false });
    setIsDirty(false);
    setModuleFilter(null);
    pendingReauthActionRef.current = null;
    setReauthState({ isOpen: false, reason: '', error: null, submitting: false });
    clearToast();
    setActiveModuleState('dashboard');
  }, [service, clearToast, setAuthErrorCodeTracked]);

  const handleServiceError = useCallback((err: unknown, retryAction?: () => Promise<void>) => {
    if (err instanceof CmsAuthError) {
      if (err.code === 'REAUTH_REQUIRED') {
        pendingReauthActionRef.current = retryAction ?? null;
        setReauthState({
          isOpen: true,
          reason: err.message,
          error: null,
          submitting: false,
        });
        return;
      }
      setAuthError(err.message);
      setAuthErrorCodeTracked(err.code);
      showToast('error', err.message);
      if (err.code === 'SESSION_EXPIRED' || err.code === 'ACCOUNT_SUSPENDED' || err.code === 'CONSUMER_FORBIDDEN') {
        setActor(null);
        setIsDirty(false);
      }
    } else if (err instanceof Error) {
      setAuthError(err.message);
      showToast('error', err.message);
    } else {
      showToast('error', 'Terjadi kesalahan sistem yang tidak terduga. Silakan coba lagi.');
    }
  }, [showToast, setAuthErrorCodeTracked]);

  const cancelReauth = useCallback(() => {
    pendingReauthActionRef.current = null;
    setReauthState({ isOpen: false, reason: '', error: null, submitting: false });
  }, []);

  const submitReauth = useCallback(async (password: string): Promise<void> => {
    if (!service.reauthenticateStaff) {
      cancelReauth();
      return;
    }
    setReauthState((prev) => ({ ...prev, submitting: true, error: null }));
    try {
      await service.reauthenticateStaff(password);
      const pending = pendingReauthActionRef.current;
      pendingReauthActionRef.current = null;
      setReauthState({ isOpen: false, reason: '', error: null, submitting: false });
      showToast('success', 'Konfirmasi keamanan berhasil.');
      if (pending) {
        await pending();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Kata sandi konfirmasi tidak cocok.';
      setReauthState((prev) => ({ ...prev, submitting: false, error: msg }));
    }
  }, [service, cancelReauth, showToast]);

  const submitGoogleReauth = useCallback(async (): Promise<void> => {
    if (!service.reauthenticateWithGoogle) {
      cancelReauth();
      return;
    }
    setReauthState((prev) => ({ ...prev, submitting: true, error: null }));
    try {
      await service.reauthenticateWithGoogle();
      const pending = pendingReauthActionRef.current;
      pendingReauthActionRef.current = null;
      setReauthState({ isOpen: false, reason: '', error: null, submitting: false });
      showToast('success', 'Konfirmasi keamanan dengan Google berhasil.');
      if (pending) {
        await pending();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Konfirmasi keamanan dengan Google gagal.';
      setReauthState((prev) => ({ ...prev, submitting: false, error: msg }));
    }
  }, [service, cancelReauth, showToast]);

  const checkPermission = useCallback((perm: PermissionKey): boolean => {
    if (!actor || !canAccessCms(actor)) {
      return false;
    }
    return hasPermission(actor, perm);
  }, [actor]);

  return (
    <AuthContext.Provider
      value={{
        actor,
        authInitializing,
        authError,
        authErrorCode,
        getLastAuthErrorCode,
        emailVerificationNeeded,
        mfaState,
        activeModule,
        moduleFilter,
        pendingHashModule,
        clearPendingHashModule,
        toast,
        isDirty,
        reauthState,
        service,
        setActiveModule,
        navigateWithFilter,
        clearModuleFilter,
        showToast,
        clearToast,
        setIsDirty,
        login,
        loginWithGoogle,
        submitMfaCode,
        cancelMfaChallenge,
        logout,
        handleServiceError,
        submitReauth,
        submitGoogleReauth,
        cancelReauth,
        checkPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
