import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronRight,
  HelpCircle,
  Image,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { CmsModuleKey, useAuth } from '../context/AuthContext';
import { AccountStatusBadge, RoleBadge, UserAvatar } from './NeoComponents';
import { ConfirmDialog, containDialogFocus, ReauthModal, ToastBanner } from './NeoPrimitives';
import { OopsieEatsLogo } from './OopsieEatsLogo';
import { AccountSettingsModal } from './AccountSettingsModal';
import { LogoutConfirmModal } from './LogoutConfirmModal';
import { HelpCenterModal } from './HelpCenterModal';
import { getOnboardingStorageKey } from './OnboardingChecklist';

const SIDEBAR_COLLAPSE_KEY = 'oopsieeats_sidebar_collapsed';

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
    pendingHashModule,
    clearPendingHashModule,
    reauthState,
    submitReauth,
    submitGoogleReauth,
    cancelReauth,
    service,
    showToast,
  } = useAuth();

  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showHelpCenter, setShowHelpCenter] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeMenuRef = useRef<HTMLButtonElement>(null);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const workspace = workspaceRef.current;
    const sidebar = sidebarRef.current;
    const mobile = window.matchMedia('(max-width: 960px)');
    const closeOnDesktop = () => {
      if (!mobile.matches) setMobileMenuOpen(false);
    };
    mobile.addEventListener('change', closeOnDesktop);
    closeMenuRef.current?.focus();
    workspace?.setAttribute('inert', '');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
      if (sidebar) containDialogFocus(e, sidebar);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      workspace?.removeAttribute('inert');
      if (mobile.matches) menuButtonRef.current?.focus();
      mobile.removeEventListener('change', closeOnDesktop);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  if (!actor) {
    return null;
  }

  const toggleSidebarCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // Abaikan jika localStorage tidak tersedia
      }
      return next;
    });
  };

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{
      key: CmsModuleKey;
      label: string;
      icon: React.ReactNode;
      visible: boolean;
    }>;
  }> = [
    {
      groupLabel: 'Operasional',
      items: [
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
      ],
    },
    {
      groupLabel: 'Katalog & Editorial',
      items: [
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
      ],
    },
    {
      groupLabel: 'Administrasi',
      items: [
        {
          key: 'staff',
          label: 'Tim & Audit',
          icon: <ShieldCheck size={18} aria-hidden="true" />,
          visible: checkPermission('staff:manage') || checkPermission('audit_logs:read'),
        },
      ],
    },
  ];

  const handleNavSelect = (key: CmsModuleKey) => {
    setMobileMenuOpen(false);
    if (key === activeModule) return;
    navigateSafely(() => setActiveModule(key));
  };

  const navigateSafely = (navigate: () => void) => {
    if (isDirty) setPendingNavigation(() => navigate);
    else navigate();
  };

  const resetOnboarding = () => {
    try {
      sessionStorage.removeItem(getOnboardingStorageKey(actor.id));
      window.dispatchEvent(new CustomEvent('oopsieeats:onboarding-reset'));
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }
    setActiveModule('dashboard');
    showToast('info', 'Panduan mulai cepat ditampilkan kembali di Ringkasan.');
  };

  const isCollapsedView = collapsed && !mobileMenuOpen;

  return (
    <div className="neo-shell">
      <a href="#cms-main-content" className="neo-skip-link" tabIndex={mobileMenuOpen ? -1 : undefined}>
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
        ref={sidebarRef}
        id="cms-navigation"
        data-testid="cms-sidebar"
        role={mobileMenuOpen ? 'dialog' : undefined}
        aria-modal={mobileMenuOpen || undefined}
        className={`neo-sidebar ${isCollapsedView ? 'collapsed' : ''} ${mobileMenuOpen ? 'open' : ''}`}
        aria-label="Navigasi Utama CMS"
      >
        <div className="neo-sidebar-top">
          <div className="neo-brand-box">
            <OopsieEatsLogo size={34} />
            {!isCollapsedView && (
              <div className="neo-brand-text">
                <div className="neo-brand-title">OopsieEats CMS</div>
                <p className="neo-brand-subtitle">Operasi Nutrisi & Editorial</p>
              </div>
            )}
            <button
              type="button"
              className="neo-btn neo-btn-sm neo-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(false)}
              ref={closeMenuRef}
              aria-label="Tutup menu navigasi"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Modul CMS">
            {navGroups.map((group) => {
              const visibleItems = group.items.filter((item) => item.visible);
              if (visibleItems.length === 0) return null;
              return (
                <div key={group.groupLabel} className="neo-nav-group">
                  {!isCollapsedView && (
                    <div className="neo-nav-group-label">{group.groupLabel}</div>
                  )}
                  <div className="neo-nav-list">
                    {visibleItems.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        data-testid={`nav-${item.key}`}
                        data-tooltip={isCollapsedView ? item.label : undefined}
                        title={isCollapsedView ? item.label : undefined}
                        aria-label={item.label}
                        className={`neo-nav-btn ${activeModule === item.key ? 'active' : ''}`}
                        aria-current={activeModule === item.key ? 'page' : undefined}
                        onClick={() => handleNavSelect(item.key)}
                      >
                        {item.icon}
                        {!isCollapsedView && <span>{item.label}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Profil Staf & Aksi Akun */}
        <div className="neo-sidebar-footer">
          <button
            type="button"
            data-testid="btn-toggle-sidebar"
            className="neo-btn neo-btn-sm neo-sidebar-collapse-btn"
            onClick={toggleSidebarCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Perluas sidebar navigasi' : 'Ciutkan sidebar navigasi'}
            title={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {isCollapsedView ? (
              <PanelLeftOpen size={16} aria-hidden="true" />
            ) : (
              <>
                <span>Ciutkan Sidebar</span>
                <PanelLeftClose size={16} aria-hidden="true" />
              </>
            )}
          </button>

          {isCollapsedView ? (
            <div className="neo-sidebar-collapsed-actions">
              <button
                type="button"
                data-testid="btn-open-account-settings"
                className="neo-btn neo-btn-sm neo-icon-btn-collapsed"
                title={`Pengaturan Akun (${actor.name})`}
                aria-label="Pengaturan Akun"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowAccountSettings(true);
                }}
              >
                <Settings size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="btn-logout"
                className="neo-btn neo-btn-sm neo-btn-alert neo-icon-btn-collapsed"
                title="Keluar Sesi"
                aria-label="Keluar Sesi"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowLogoutConfirm(true);
                }}
              >
                <LogOut size={16} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="neo-sidebar-profile">
              <div className="neo-sidebar-profile-head">
                <UserAvatar name={actor.name} size="md" />
                <div className="neo-user-cell-meta">
                  <div className="neo-user-cell-name neo-truncate">{actor.name}</div>
                  <div className="neo-user-cell-email neo-truncate">{actor.email}</div>
                </div>
              </div>

              <div className="neo-row">
                <RoleBadge role={actor.role} />
                <AccountStatusBadge status={actor.status} />
              </div>

              <div className="neo-stack-sm">
                <button
                  type="button"
                  data-testid="btn-open-account-settings"
                  className="neo-btn neo-btn-sm"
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
          )}
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="neo-main" ref={workspaceRef}>
        <header className="neo-topbar">
          <div className="neo-topbar-left">
            <button
              type="button"
              className="neo-btn neo-btn-sm neo-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              ref={menuButtonRef}
              aria-controls="cms-navigation"
              aria-expanded={mobileMenuOpen}
              aria-label="Buka menu navigasi"
            >
              <Menu size={18} aria-hidden="true" />
            </button>
            <nav aria-label="Breadcrumb" className="neo-breadcrumb">
              <span className="neo-breadcrumb-prefix">
                <span>OopsieEats CMS</span>
                <ChevronRight size={14} aria-hidden="true" />
              </span>
              <span className="neo-breadcrumb-current">
                {moduleLabels[activeModule] || activeModule}
              </span>
            </nav>
          </div>

          <div className="neo-topbar-right">
            {isDirty && (
              <span className="neo-badge neo-badge-hazard">Belum disimpan</span>
            )}
            {checkPermission('articles:publish') && actor.role === 'content_editor' && (
              <span className="neo-badge neo-badge-lime">Izin Terbit</span>
            )}
            <button
              type="button"
              data-testid="btn-open-help"
              aria-label="Panduan"
              className="neo-btn neo-btn-sm"
              onClick={() => setShowHelpCenter(true)}
            >
              <HelpCircle size={15} aria-hidden="true" />
              <span className="neo-topbar-help-label">Panduan</span>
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
        onGoogleReauth={service.reauthenticateWithGoogle ? () => void submitGoogleReauth() : undefined}
        onCancel={cancelReauth}
      />

      {/* Unsaved Changes Navigation Guard */}
      <ConfirmDialog
        open={pendingNavigation !== null || pendingHashModule !== null}
        title="Perubahan Belum Disimpan"
        message="Formulir yang sedang Anda edit memiliki perubahan yang belum disimpan. Jika berpindah halaman sekarang, perubahan tersebut akan hilang."
        confirmLabel="Pindah Halaman"
        cancelLabel="Tetap di Sini"
        tone="warning"
        onConfirm={() => {
          setPendingNavigation(null);
          setIsDirty(false);
          if (pendingHashModule) setActiveModule(pendingHashModule);
          else pendingNavigation?.();
        }}
        onCancel={() => {
          setPendingNavigation(null);
          clearPendingHashModule();
        }}
      />

      {/* Pusat Panduan */}
      <HelpCenterModal
        open={showHelpCenter}
        onClose={() => setShowHelpCenter(false)}
        onResetOnboarding={checkPermission('dashboard:view') ? () => {
          if (activeModule === 'dashboard') resetOnboarding();
          else navigateSafely(resetOnboarding);
        } : undefined}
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
