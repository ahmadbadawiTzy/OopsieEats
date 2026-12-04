import React, { Suspense, lazy } from 'react';
import { Layout } from './components/Layout';
import { SkeletonBlock } from './components/NeoPrimitives';
import { AuthProvider, useAuth } from './context/AuthContext';
import { canAccessCms } from './core/rbac';
import { LoginPage } from './pages/LoginPage';
import { CmsDataService } from './services/cmsRepository';
import { CmsUserRecord } from './types/models';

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

const CmsRouter: React.FC = () => {
  const { actor, activeModule, checkPermission } = useAuth();

  if (!actor || !canAccessCms(actor)) {
    return <LoginPage />;
  }

  const renderActivePage = () => {
    switch (activeModule) {
      case 'dashboard':
        return checkPermission('dashboard:view') ? <DashboardPage /> : <FoodsPage />;
      case 'users':
        return checkPermission('users:read') ? <UsersPage /> : <DashboardPage />;
      case 'foods':
        return checkPermission('foods:read') ? <FoodsPage /> : <DashboardPage />;
      case 'content':
        return checkPermission('articles:write_draft') ? <ContentPage /> : <DashboardPage />;
      case 'media':
        return checkPermission('media:upload') ? <MediaPage /> : <DashboardPage />;
      case 'staff':
        return checkPermission('audit_logs:read') ? <StaffAccessPage /> : <DashboardPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <Layout>
      <Suspense fallback={<ModuleLoadingFallback />}>{renderActivePage()}</Suspense>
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
