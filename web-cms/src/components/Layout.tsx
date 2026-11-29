import React, { useState } from 'react';
import {
  BookOpen,
  Image,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Users,
  Utensils,
  Settings,
  ChevronRight,
} from 'lucide-react';
import { CmsModuleKey, useAuth } from '../context/AuthContext';
import { AccountStatusBadge, RoleBadge } from './NeoComponents';
import { OopsieEatsLogo } from './OopsieEatsLogo';
import { AccountSettingsModal } from './AccountSettingsModal';
import { LogoutConfirmModal } from './LogoutConfirmModal';

const moduleLabels: Record<CmsModuleKey, string> = {
  dashboard: 'Ringkasan & Metrik',
  users: 'Manajemen Pengguna',
  foods: 'Katalog & Nutrisi Makanan',
  content: 'Editorial & Artikel Edukasi',
  media: 'Penyimpanan Media & Aset',
  staff: 'Staf & Audit Trail',
};

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { actor, activeModule, setActiveModule, logout, checkPermission } = useAuth();
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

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
      {/* Sidebar Navigasi */}
      <aside className="neo-sidebar" aria-label="Menu Utama Web CMS">
        <div>
          <div className="neo-brand-box" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <OopsieEatsLogo size={36} />
            <div>
              <h1 className="neo-brand-title" style={{ fontSize: '1.15rem', margin: 0 }}>OopsieEats CMS</h1>
              <p className="neo-brand-subtitle" style={{ fontSize: '0.72rem', margin: 0 }}>SaaS Operations & Editorial</p>
            </div>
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

        {/* Profil Mini & Quick Settings */}
        <div className="neo-card-recess" style={{ marginTop: '1.5rem', padding: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: 'var(--neo-lime)',
                border: '2px solid var(--neo-ink)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 900,
                fontSize: '0.95rem',
                flexShrink: 0,
              }}
            >
              {actor.name.charAt(0).toUpperCase()}
            </div>
            <div style={{ overflow: 'hidden' }}>
              <div style={{ fontWeight: 800, fontSize: '0.85rem', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                {actor.name}
              </div>
              <div
                style={{
                  fontSize: '0.72rem',
                  color: 'var(--neo-ink-secondary)',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                }}
              >
                {actor.email}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.75rem' }}>
            <RoleBadge role={actor.role} />
            <AccountStatusBadge status={actor.status} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <button
              type="button"
              data-testid="btn-open-account-settings"
              className="neo-btn"
              style={{
                width: '100%',
                padding: '0.5rem',
                fontSize: '0.8rem',
                fontWeight: 700,
                background: 'var(--neo-paper)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
              }}
              onClick={() => setShowAccountSettings(true)}
            >
              <Settings size={15} />
              <span>Pengaturan Akun</span>
            </button>

            <button
              type="button"
              data-testid="btn-logout"
              className="neo-btn neo-btn-alert"
              style={{
                width: '100%',
                padding: '0.5rem',
                fontSize: '0.8rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.4rem',
              }}
              onClick={() => setShowLogoutConfirm(true)}
            >
              <LogOut size={15} />
              <span>Keluar Sesi</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Container */}
      <div className="neo-main">
        {/* Topbar dengan Breadcrumb & Status */}
        <header className="neo-topbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.85rem 1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem' }}>
            <span style={{ color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>OopsieEats CMS</span>
            <ChevronRight size={14} style={{ color: 'var(--neo-ink-secondary)' }} />
            <span style={{ fontWeight: 900, color: 'var(--neo-ink)' }}>
              {moduleLabels[activeModule] || activeModule}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              data-testid="btn-topbar-account-settings"
              onClick={() => setShowAccountSettings(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: 'var(--neo-canvas)',
                border: '2px solid var(--neo-ink)',
                borderRadius: '6px',
                padding: '0.35rem 0.65rem',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.78rem',
              }}
              title="Klik untuk membuka pengaturan akun"
            >
              <Settings size={14} />
              <span>Profil Saya</span>
            </button>

            <RoleBadge role={actor.role} />
            {checkPermission('articles:publish') && (
              <span className="neo-badge neo-badge-lime" style={{ fontSize: '0.72rem' }}>
                PUBLISHER
              </span>
            )}
          </div>
        </header>

        {/* Content View */}
        <main className="neo-content">{children}</main>
      </div>

      {/* Modal Pengaturan Akun Mandiri */}
      <AccountSettingsModal
        isOpen={showAccountSettings}
        onClose={() => setShowAccountSettings(false)}
      />

      {/* Modal Konfirmasi Logout */}
      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={async () => {
          setShowLogoutConfirm(false);
          await logout();
        }}
      />
    </div>
  );
};
