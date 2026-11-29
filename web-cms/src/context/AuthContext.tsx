import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { canAccessCms, hasPermission } from '../core/rbac';
import { CmsAuthError, CmsDataService } from '../services/cmsRepository';
import { CmsUserRecord } from '../types/models';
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

interface AuthContextValue {
  actor: CmsUserRecord | null;
  authError: string | null;
  activeModule: CmsModuleKey;
  moduleFilter: string | null;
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
  logout: () => Promise<void>;
  handleServiceError: (err: unknown, retryAction?: () => Promise<void>) => void;
  submitReauth: (password: string) => Promise<void>;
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
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeModule, setActiveModuleState] = useState<CmsModuleKey>(() => parseModuleFromHash() ?? 'dashboard');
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

  useEffect(() => service.onSessionExpired?.(() => {
    setActor(null);
    setIsDirty(false);
    setAuthError('Sesi telah berakhir. Silakan masuk kembali.');
    showToast('warning', 'Sesi telah berakhir. Silakan masuk kembali.');
  }), [service, showToast]);

  // Sinkronisasi ringan URL hash agar tombol Back/Forward browser bekerja
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHashChange = () => {
      const next = parseModuleFromHash();
      if (next) {
        setActiveModuleState(next);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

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
    clearToast();
    try {
      const user = await service.loginStaff(email, password);
      setActor(user);
      setIsDirty(false);
      setActiveModule('dashboard');
      return true;
    } catch (err: unknown) {
      setActor(null);
      if (err instanceof CmsAuthError && err.code === 'TOO_MANY_REQUESTS') {
        setAuthError(err.message);
      } else {
        setAuthError('Email atau kata sandi salah, atau akses tidak tersedia.');
      }
      return false;
    }
  }, [service, clearToast, setActiveModule]);

  const logout = useCallback(async (): Promise<void> => {
    await service.logoutStaff();
    setActor(null);
    setAuthError(null);
    setIsDirty(false);
    setModuleFilter(null);
    pendingReauthActionRef.current = null;
    setReauthState({ isOpen: false, reason: '', error: null, submitting: false });
    clearToast();
    setActiveModuleState('dashboard');
  }, [service, clearToast]);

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
  }, [showToast]);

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
        authError,
        activeModule,
        moduleFilter,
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
        logout,
        handleServiceError,
        submitReauth,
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
