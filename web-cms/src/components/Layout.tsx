import React, { useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  HelpCircle,
  Image,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { CmsModuleKey, useAuth } from '../context/AuthContext';
import { AccountStatusBadge, RoleBadge } from './NeoComponents';
import { ConfirmDialog, ReauthModal, ToastBanner } from './NeoPrimitives';
import { OopsieEatsLogo } from './OopsieEatsLogo';
import { AccountSettingsModal } from './AccountSettingsModal';
import { LogoutConfirmModal } from './LogoutConfirmModal';
import { HelpCenterModal } from './HelpCenterModal';
import { getOnboardingStorageKey } from './OnboardingChecklist';

const moduleLabels: Record<CmsModuleKey, string> = {
  dashboard: 'Ringkasan Operasional',
  users: 'Pengguna Aplikasi',
  foods: 'Katalog Makanan',
  content: 'Konten & Artikel',
  media: 'Pustaka Media',
  staff: 'Tim & Audit',
};

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    actor,
    activeModule,
    setActiveModule,
    logout,
    checkPermission,
    toast,
    clearToast,
    isDirty,
    setIsDirty,
    reauthState,
    submitReauth,
    cancelReauth,
    showToast,
  } = useAuth();

  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showHelpCenter, setShowHelpCenter] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingNavTarget, setPendingNavTarget] = useState<CmsModuleKey | null>(null);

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
      label: 'Ringkasan',
      icon: <LayoutDashboard size={18} aria-hidden="true" />,
      visible: checkPermission('dashboard:view'),
    },
    {
      key: 'users',
      label: 'Pengguna Aplikasi',
      icon: <Users size={18} aria-hidden="true" />,
      visible: checkPermission('users:read'),
    },
    {
      key: 'foods',
      label: 'Katalog Makanan',
      icon: <Utensils size={18} aria-hidden="true" />,
      visible: checkPermission('foods:write'),
    },
    {
      key: 'content',
      label: 'Konten & Artikel',
      icon: <BookOpen size={18} aria-hidden="true" />,
      visible: checkPermission('articles:write_draft'),
    },
    {
      key: 'media',
      label: 'Pustaka Media',
      icon: <Image size={18} aria-hidden="true" />,
      visible: checkPermission('media:upload'),
    },
    {
      key: 'staff',
      label: 'Tim & Audit',
      icon: <ShieldCheck size={18} aria-hidden="true" />,
      visible: checkPermission('staff:manage') || checkPermission('audit_logs:read'),
    },
  ];

  const handleNavSelect = (key: CmsModuleKey) => {
    setMobileMenuOpen(false);
    if (key === activeModule) return;
    if (isDirty) {
      setPendingNavTarget(key);
      return;
    }
    setActiveModule(key);
  };

  const handleResetOnboarding = () => {
    try {
      sessionStorage.removeItem(getOnboardingStorageKey(actor.id));
      window.dispatchEvent(new CustomEvent('oopsieeats:onboarding-reset'));
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }
    setActiveModule('dashboard');
    showToast('info', 'Panduan mulai cepat ditampilkan kembali di Ringkasan.');
  };

  return (
    <div className="neo-shell">
      <a href="#cms-main-content" className="neo-skip-link">
        Lewati ke konten utama
      </a>

      {/* Backdrop Drawer Mobile */}
      <div
        className={`neo-sidebar-backdrop ${mobileMenuOpen ? 'open' : ''}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar Navigasi */}
      <aside
        className={`neo-sidebar ${mobileMenuOpen ? 'open' : ''}`}
        aria-label="Navigasi Utama CMS"
      >
        <div>
          <div className="neo-brand-box">
            <OopsieEatsLogo size={36} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="neo-brand-title">OopsieEats CMS</div>
              <p className="neo-brand-subtitle">Operasi Nutrisi & Editorial</p>
            </div>
            <button
              type="button"
              className="neo-btn neo-btn-sm neo-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Tutup menu navigasi"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <nav className="neo-nav-list" aria-label="Modul CMS">
            {navItems
              .filter((item) => item.visible)
              .map((item) => (
                <button
                  key={item.key}
                  type="button"
                  data-testid={`nav-${item.key}`}
                  className={`neo-nav-btn ${activeModule === item.key ? 'active' : ''}`}
                  aria-current={activeModule === item.key ? 'page' : undefined}
                  onClick={() => handleNavSelect(item.key)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
          </nav>
        </div>

        {/* Profil Staf & Aksi Akun */}
        <div className="neo-sidebar-footer">
          <div className="neo-card-recess" style={{ padding: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div
                aria-hidden="true"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: 'var(--neo-lime)',
                  border: 'var(--neo-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  flexShrink: 0,
                }}
              >
                {actor.name.charAt(0).toUpperCase()}
              </div>
              <div style={{ overflow: 'hidden', minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                    overflow: 'hidden',
                  }}
                >
                  {actor.name}
                </div>
                <div
                  style={{
                    fontSize: '0.76rem',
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

            <div className="neo-row" style={{ marginBottom: 10 }}>
              <RoleBadge role={actor.role} />
              <AccountStatusBadge status={actor.status} />
            </div>

            <div className="neo-stack-sm">
              <button
                type="button"
                data-testid="btn-open-account-settings"
                className="neo-btn neo-btn-sm"
                style={{ width: '100%' }}
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowAccountSettings(true);
                }}
              >
                <Settings size={15} aria-hidden="true" />
                <span>Pengaturan Akun</span>
              </button>

              <button
                type="button"
                data-testid="btn-logout"
                className="neo-btn neo-btn-sm neo-btn-alert"
                style={{ width: '100%' }}
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowLogoutConfirm(true);
                }}
              >
                <LogOut size={15} aria-hidden="true" />
                <span>Keluar Sesi</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="neo-main">
        <header className="neo-topbar">
          <div className="neo-topbar-left">
            <button
              type="button"
              className="neo-btn neo-btn-sm neo-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
            >
              <Menu size={18} aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="neo-row" style={{ fontSize: '0.88rem' }}>
              <span style={{ color: 'var(--neo-ink-secondary)', fontWeight: 600 }}>
                OopsieEats CMS
              </span>
              <ChevronRight size={14} aria-hidden="true" style={{ color: 'var(--neo-ink-muted)' }} />
              <span style={{ fontWeight: 700, color: 'var(--neo-ink)' }}>
                {moduleLabels[activeModule] || activeModule}
              </span>
            </nav>
          </div>

          <div className="neo-topbar-right">
            {isDirty && (
              <span className="neo-badge neo-badge-hazard">Ada perubahan belum disimpan</span>
            )}
            {checkPermission('articles:publish') && actor.role === 'content_editor' && (
              <span className="neo-badge neo-badge-lime">Izin Terbit</span>
            )}
            <button
              type="button"
              data-testid="btn-open-help"
              className="neo-btn neo-btn-sm"
              onClick={() => setShowHelpCenter(true)}
            >
              <HelpCircle size={15} aria-hidden="true" />
              <span>Panduan</span>
            </button>
          </div>
        </header>

        <main id="cms-main-content" className="neo-content" tabIndex={-1}>
          {children}
        </main>
      </div>

      {/* Global Toast Feedback */}
      <ToastBanner toast={toast} onDismiss={clearToast} />

      {/* Re-authentication Modal for Sensitive Operations */}
      <ReauthModal
        open={reauthState.isOpen}
        reason={reauthState.reason}
        error={reauthState.error}
        submitting={reauthState.submitting}
        onSubmit={(password) => void submitReauth(password)}
        onCancel={cancelReauth}
      />

      {/* Unsaved Changes Navigation Guard */}
      <ConfirmDialog
        open={pendingNavTarget !== null}
        title="Perubahan Belum Disimpan"
        message="Formulir yang sedang Anda edit memiliki perubahan yang belum disimpan. Jika berpindah halaman sekarang, perubahan tersebut akan hilang."
        confirmLabel="Pindah Halaman"
        cancelLabel="Tetap di Sini"
        tone="warning"
        onConfirm={() => {
          const target = pendingNavTarget;
          setPendingNavTarget(null);
          setIsDirty(false);
          if (target) setActiveModule(target);
        }}
        onCancel={() => setPendingNavTarget(null)}
      />

      {/* Pusat Panduan */}
      <HelpCenterModal
        open={showHelpCenter}
        onClose={() => setShowHelpCenter(false)}
        onResetOnboarding={handleResetOnboarding}
      />

      {/* Pengaturan Akun */}
      <AccountSettingsModal
        isOpen={showAccountSettings}
        onClose={() => setShowAccountSettings(false)}
      />

      {/* Konfirmasi Keluar Sesi */}
      <LogoutConfirmModal
        isOpen={showLogoutConfirm}
        isDirty={isDirty}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={async () => {
          setShowLogoutConfirm(false);
          await logout();
        }}
      />
    </div>
  );
};
