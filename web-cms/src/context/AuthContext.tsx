import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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

interface AuthContextValue {
  actor: CmsUserRecord | null;
  authError: string | null;
  errorCode: string | null;
  activeModule: CmsModuleKey;
  service: CmsDataService;
  setActiveModule: (mod: CmsModuleKey) => void;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  handleServiceError: (err: unknown) => void;
  checkPermission: (perm: PermissionKey) => boolean;
  refreshActorState: (updated: CmsUserRecord) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [activeModule, setActiveModule] = useState<CmsModuleKey>('dashboard');

  useEffect(() => service.onSessionExpired?.(() => {
    setActor(null);
    setAuthError('Sesi telah berakhir. Silakan masuk kembali.');
  }), [service]);

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    setErrorCode(null);
    try {
      const user = await service.loginStaff(email, password);
      setActor(user);
      setActiveModule(user.role === 'staff' ? 'foods' : 'dashboard');
      return true;
    } catch (err: unknown) {
      setActor(null);
      if (err instanceof CmsAuthError) {
        setErrorCode(err.code);
        if (err.code === 'TOO_MANY_REQUESTS') {
          setAuthError(err.message);
        } else {
          setAuthError('Email atau kata sandi salah, atau akses tidak tersedia.');
        }
      } else {
        setAuthError('Email atau kata sandi salah, atau akses tidak tersedia.');
      }
      return false;
    }
  }, [service]);

  const logout = useCallback(async (): Promise<void> => {
    await service.logoutStaff();
    setActor(null);
    setAuthError(null);
    setErrorCode(null);
    setActiveModule('dashboard');
  }, [service]);

  const handleServiceError = useCallback((err: unknown) => {
    if (err instanceof CmsAuthError) {
      setErrorCode(err.code);
      setAuthError(err.message);
      if (err.code === 'SESSION_EXPIRED' || err.code === 'ACCOUNT_SUSPENDED' || err.code === 'CONSUMER_FORBIDDEN') {
        setActor(null);
      }
    } else if (err instanceof Error) {
      setAuthError(err.message);
    }
  }, []);

  const checkPermission = useCallback((perm: PermissionKey): boolean => {
    if (!actor || !canAccessCms(actor)) {
      return false;
    }
    return hasPermission(actor, perm);
  }, [actor]);

  const refreshActorState = useCallback((updated: CmsUserRecord) => {
    setActor((current) => {
      if (current && updated.id === current.id) {
        service.setCurrentActor(updated);
        return updated;
      }
      return current;
    });
  }, [service]);

  return (
    <AuthContext.Provider
      value={{
        actor,
        authError,
        errorCode,
        activeModule,
        service,
        setActiveModule,
        login,
        logout,
        handleServiceError,
        checkPermission,
        refreshActorState,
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
