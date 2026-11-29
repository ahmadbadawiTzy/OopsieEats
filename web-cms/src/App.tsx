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
import { CmsDataService, InMemoryCmsDataService } from './services/cmsRepository';
import { CmsUserRecord } from './types/models';

const CmsRouter: React.FC = () => {
  const { actor, activeModule } = useAuth();

  if (!actor || !canAccessCms(actor)) {
    return <LoginPage />;
  }

  const renderActivePage = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardPage />;
      case 'users':
        return <UsersPage />;
      case 'foods':
        return <FoodsPage />;
      case 'content':
        return <ContentPage />;
      case 'media':
        return <MediaPage />;
      case 'staff':
        return <StaffAccessPage />;
      default:
        return <DashboardPage />;
    }
  };

  return <Layout>{renderActivePage()}</Layout>;
};

export const App: React.FC<{
  service?: CmsDataService;
  initialActor?: CmsUserRecord | null;
}> = ({ service, initialActor = null }) => {
  const [defaultService] = React.useState<CmsDataService>(() => service ?? new InMemoryCmsDataService());
  return (
    <AuthProvider service={defaultService} initialActor={initialActor}>
      <CmsRouter />
    </AuthProvider>
  );
};
export default App;
