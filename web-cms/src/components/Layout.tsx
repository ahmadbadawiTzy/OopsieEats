import React from 'react';
import {
  BookOpen,
  Image,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Users,
  Utensils,
} from 'lucide-react';
import { CmsModuleKey, useAuth } from '../context/AuthContext';
import { AccountStatusBadge, RoleBadge } from './NeoComponents';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { actor, activeModule, setActiveModule, logout, checkPermission } = useAuth();

  if (!actor) {
    return null;
  }

  const navItems: Array<{
    key: CmsModuleKey;
    label: string;
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    {
      key: 'dashboard',
      label: 'Dashboard',
      icon: <LayoutDashboard size={18} />,
      visible: checkPermission('dashboard:view'),
    },
    {
      key: 'users',
      label: 'User Management',
      icon: <Users size={18} />,
      visible: checkPermission('users:read'),
    },
    {
      key: 'foods',
      label: 'Food Management',
      icon: <Utensils size={18} />,
      visible: checkPermission('foods:write') || actor.role === 'staff',
    },
    {
      key: 'content',
      label: 'Content Management',
      icon: <BookOpen size={18} />,
      visible: checkPermission('articles:write_draft'),
    },
    {
      key: 'media',
      label: 'Media Management',
      icon: <Image size={18} />,
      visible: checkPermission('media:upload'),
    },
    {
      key: 'staff',
      label: 'Staff & Access',
      icon: <ShieldCheck size={18} />,
      visible: checkPermission('staff:manage') || checkPermission('audit_logs:read'),
    },
  ];

  return (
    <div className="neo-shell">
      <aside className="neo-sidebar" aria-label="Menu Utama Web CMS">
        <div>
          <div className="neo-brand-box">
            <h1 className="neo-brand-title">OopsieEats CMS</h1>
            <p className="neo-brand-subtitle">Editorial Operations Platform</p>
          </div>
          <nav className="neo-nav-list">
            {navItems
              .filter((item) => item.visible)
              .map((item) => (
                <button
                  key={item.key}
                  type="button"
                  data-testid={`nav-${item.key}`}
                  className={`neo-nav-btn ${activeModule === item.key ? 'active' : ''}`}
                  onClick={() => setActiveModule(item.key)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
          </nav>
        </div>

        <div className="neo-card-recess" style={{ marginTop: '1.5rem' }}>
          <div style={{ fontWeight: 800, fontSize: '0.85rem', marginBottom: '0.25rem' }}>
            {actor.name}
          </div>
          <div
            style={{
              fontSize: '0.75rem',
              color: 'var(--neo-ink-secondary)',
              marginBottom: '0.5rem',
              wordBreak: 'break-all',
            }}
          >
            {actor.email}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.75rem' }}>
            <RoleBadge role={actor.role} />
            <AccountStatusBadge status={actor.status} />
          </div>
          <button
            type="button"
            data-testid="btn-logout"
            className="neo-btn neo-btn-alert"
            style={{ width: '100%' }}
            onClick={() => void logout()}
          >
            <LogOut size={16} />
            <span>Keluar Sesi Staf</span>
          </button>
        </div>
      </aside>

      <div className="neo-main">
        <header className="neo-topbar">
          <div>
            <span style={{ fontWeight: 900, fontSize: '0.95rem' }}>
              Modul Aktif: {activeModule.toUpperCase()}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <RoleBadge role={actor.role} />
            {checkPermission('articles:publish') && (
              <span className="neo-badge neo-badge-lime">IZIN PUBLISH AKTIF</span>
            )}
          </div>
        </header>
        <main className="neo-content">{children}</main>
      </div>
    </div>
  );
};
