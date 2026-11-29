import React from 'react';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { canAccessCms } from './core/rbac';
import { ContentPage } from './pages/ContentPage';
import { DashboardPage } from './pages/DashboardPage';
import { FoodsPage } from './pages/FoodsPage';
import { LoginPage } from './pages/LoginPage';
import { MediaPage } from './pages/MediaPage';
import { StaffAccessPage } from './pages/StaffAccessPage';
import { UsersPage } from './pages/UsersPage';
import { CmsDataService } from './services/cmsRepository';
import { CmsUserRecord } from './types/models';

const CmsRouter: React.FC = () => {
  const { actor, activeModule, checkPermission } = useAuth();

  if (!actor || !canAccessCms(actor)) {
    return <LoginPage />;
  }

  const renderActivePage = () => {
    if (actor.role === 'staff') return <FoodsPage />;
    switch (activeModule) {
      case 'dashboard':
        return <DashboardPage />;
      case 'users':
        return checkPermission('users:read') ? <UsersPage /> : <DashboardPage />;
      case 'foods':
        return checkPermission('foods:write') ? <FoodsPage /> : <DashboardPage />;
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

  return <Layout>{renderActivePage()}</Layout>;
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
