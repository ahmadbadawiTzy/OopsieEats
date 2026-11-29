import React, { createContext, useContext, useEffect, useState } from 'react';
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

  useEffect(() => {
    if (initialActor || actor) return;
    const maybeRestore = (service as { restoreSession?: () => Promise<CmsUserRecord | null> }).restoreSession;
    if (typeof maybeRestore === 'function') {
      void maybeRestore.call(service).then((restored) => {
        if (restored) {
          setActor(restored);
        }
      });
    }
  }, [service, initialActor, actor]);

  const login = async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    setErrorCode(null);
    try {
      const user = await service.loginStaff(email, password);
      setActor(user);
      setActiveModule('dashboard');
      return true;
    } catch (err) {
      setActor(null);
      if (err instanceof CmsAuthError) {
        setErrorCode(err.code);
        setAuthError(err.message);
      } else if (err instanceof Error) {
        setAuthError(err.message);
      } else {
        setAuthError('Gagal melakukan autentikasi staf.');
      }
      return false;
    }
  };

  const logout = async (): Promise<void> => {
    await service.logoutStaff();
    setActor(null);
    setAuthError(null);
    setErrorCode(null);
    setActiveModule('dashboard');
  };

  const handleServiceError = (err: unknown) => {
    if (err instanceof CmsAuthError) {
      setErrorCode(err.code);
      setAuthError(err.message);
      if (err.code === 'SESSION_EXPIRED' || err.code === 'ACCOUNT_SUSPENDED' || err.code === 'CONSUMER_FORBIDDEN') {
        setActor(null);
      }
    } else if (err instanceof Error) {
      setAuthError(err.message);
    }
  };

  const checkPermission = (perm: PermissionKey): boolean => {
    if (!actor || !canAccessCms(actor)) {
      return false;
    }
    return hasPermission(actor, perm);
  };

  const refreshActorState = (updated: CmsUserRecord) => {
    if (actor && updated.id === actor.id) {
      setActor(updated);
      service.setCurrentActor(updated);
    }
  };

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
