import React, { Suspense, lazy, useEffect } from 'react';
import { Layout } from './components/Layout';
import { SkeletonBlock } from './components/NeoPrimitives';
import { AuthProvider, CmsModuleKey, useAuth } from './context/AuthContext';
import { canAccessCms } from './core/rbac';
import { LoginPage } from './pages/LoginPage';
import { CmsDataService } from './services/cmsRepository';
import { CmsUserRecord } from './types/models';
import { PermissionKey } from './types/rbac';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const FoodsPage = lazy(() => import('./pages/FoodsPage').then((m) => ({ default: m.FoodsPage })));
const ContentPage = lazy(() => import('./pages/ContentPage').then((m) => ({ default: m.ContentPage })));
const MediaPage = lazy(() => import('./pages/MediaPage').then((m) => ({ default: m.MediaPage })));
const StaffAccessPage = lazy(() => import('./pages/StaffAccessPage').then((m) => ({ default: m.StaffAccessPage })));

const ModuleLoadingFallback: React.FC = () => (
  <div className="neo-stack" aria-busy="true" aria-label="Memuat modul">
    <SkeletonBlock height={96} />
    <SkeletonBlock height={220} />
  </div>
);

const modules: Record<CmsModuleKey, {
  Page: React.ComponentType;
  permission: PermissionKey;
}> = {
  dashboard: { Page: DashboardPage, permission: 'dashboard:view' },
  users: { Page: UsersPage, permission: 'users:read' },
  foods: { Page: FoodsPage, permission: 'foods:read' },
  content: { Page: ContentPage, permission: 'articles:write_draft' },
  media: { Page: MediaPage, permission: 'media:upload' },
  staff: { Page: StaffAccessPage, permission: 'audit_logs:read' },
};

const AuthRestoringScreen: React.FC = () => (
  <main
    className="neo-auth-restoring"
    data-testid="auth-restoring-screen"
    aria-busy="true"
    aria-label="Memulihkan sesi staf CMS"
    style={{
      minHeight: '100dvh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      background: 'var(--neo-canvas)',
    }}
  >
    <div className="neo-card neo-stack-sm" style={{ width: '100%', maxWidth: 380, textAlign: 'center' }}>
      <SkeletonBlock height={28} width="65%" />
      <SkeletonBlock height={16} />
      <p className="neo-help" style={{ margin: '6px 0 0', textAlign: 'left' }}>
        Memverifikasi sesi staf OopsieEats CMS...
      </p>
    </div>
  </main>
);

const CmsRouter: React.FC = () => {
  const { actor, authInitializing, activeModule, setActiveModule, checkPermission } = useAuth();
  const canEnter = Boolean(actor && canAccessCms(actor));
  const currentModule = checkPermission(modules[activeModule].permission)
    ? activeModule
    : checkPermission(modules.dashboard.permission) ? 'dashboard' : 'foods';

  useEffect(() => {
    if (canEnter && currentModule !== activeModule) setActiveModule(currentModule);
  }, [activeModule, canEnter, currentModule, setActiveModule]);

  if (authInitializing) return <AuthRestoringScreen />;

  if (!canEnter) return <LoginPage />;

  const { Page, permission } = modules[currentModule];
  if (!checkPermission(permission)) return <LoginPage />;

  return (
    <Layout>
      <Suspense fallback={<ModuleLoadingFallback />}><Page /></Suspense>
    </Layout>
  );
};

export const App: React.FC<{
  service: CmsDataService;
  initialActor?: CmsUserRecord | null;
}> = ({ service, initialActor = null }) => {
  return (
    <AuthProvider service={service} initialActor={initialActor}>
      <CmsRouter />
    </AuthProvider>
  );
};
export default App;
