import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, History, KeyRound, Settings2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ALL_STAFF_ROLES, canChangeRoleOrPermissions, getRoleBasePermissions } from '../core/rbac';
import { buildSafeCsv, formatWibDateTime } from '../core/security';
import { AccountStatusBadge, PaginationBar, RoleBadge, UserAvatar, useIsMobileViewport } from '../components/NeoComponents';
import {
  ConfirmDialog,
  EmptyState,
  FieldHelp,
  InlineAlert,
  PageHeader,
  SkeletonBlock,
} from '../components/NeoPrimitives';
import { CmsAuditLogRecord, CmsSystemConfig, CmsUserRecord } from '../types/models';
import { PermissionKey, UserRole } from '../types/rbac';

const AUDIT_PAGE_SIZE = 20;

const permissionGroups = {
  'Ruang kerja': {
    'cms:access': 'Masuk CMS',
    'dashboard:view': 'Lihat ringkasan',
  },
  'Akun dan administrasi': {
    'users:read': 'Lihat akun',
    'users:suspend': 'Tangguhkan akun',
    'users:profile_photo.read': 'Lihat foto profil privat',
    'staff:manage': 'Kelola staf',
    'permissions:manage': 'Kelola izin',
    'system_config:manage': 'Kelola konfigurasi',
    'audit_logs:read': 'Lihat jejak audit',
  },
  'Katalog makanan': {
    'foods:read': 'Lihat katalog',
    'foods:write': 'Edit katalog',
    'foods:delete': 'Hapus makanan',
  },
  Editorial: {
    'categories:write': 'Kelola kategori',
    'articles:write_draft': 'Tulis draf artikel',
    'articles:submit_review': 'Ajukan tinjauan',
    'articles:publish': 'Terbitkan artikel',
    'articles:archive': 'Arsipkan artikel',
    'articles:delete': 'Hapus artikel',
    'announcements:write': 'Kelola pengumuman',
    'media:upload': 'Unggah media',
    'media:delete': 'Hapus media',
  },
} satisfies Record<string, Partial<Record<PermissionKey, string>>>;

const rolePermissions = ALL_STAFF_ROLES.map((role) => ({
  role,
  defaults: getRoleBasePermissions(role),
}));

type StaffTab = 'team' | 'audit' | 'config';

export const StaffAccessPage: React.FC = () => {
  const {
    actor,
    service,
    handleServiceError,
    checkPermission,
    showToast,
    moduleFilter,
    clearModuleFilter,
  } = useAuth();
  const isMobile = useIsMobileViewport(900);

  const [activeTab, setActiveTab] = useState<StaffTab>('team');
  const [users, setUsers] = useState<CmsUserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<CmsAuditLogRecord[]>([]);
  const [configError, setConfigError] = useState(false);
  const [config, setConfig] = useState<CmsSystemConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const [auditPage, setAuditPage] = useState(1);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('all');

  const [atwaterInput, setAtwaterInput] = useState('30');
  const [bannerInput, setBannerInput] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    run: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  useEffect(() => {
    if (moduleFilter === 'audit' || moduleFilter === 'config' || moduleFilter === 'team') {
      setActiveTab(moduleFilter);
      clearModuleFilter();
    }
  }, [moduleFilter, clearModuleFilter]);

  const loadAll = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    setConfigError(false);
    try {
      const [userList, logs, sysCfg] = await Promise.all([
        checkPermission('users:read') ? service.listUsers(actor) : Promise.resolve([] as CmsUserRecord[]),
        checkPermission('audit_logs:read') ? service.listAuditLogs(actor) : Promise.resolve([] as CmsAuditLogRecord[]),
        service.getSystemConfig(actor).catch(() => {
          setConfigError(true);
          return null;
        }),
      ]);
      setUsers(userList);
      setAuditLogs(logs);
      if (sysCfg) {
        setConfig(sysCfg);
        setAtwaterInput(String(sysCfg.atwater_max_deviation_percent));
        setBannerInput(sysCfg.global_banner_message);
      }
    } catch (err) {
      handleServiceError(err);
    } finally {
      setLoading(false);
    }
  }, [actor, service, checkPermission, handleServiceError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const auditActionOptions = useMemo(() => {
    const set = new Set<string>();
    auditLogs.forEach((l) => set.add(l.action));
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (auditActionFilter !== 'all' && l.action !== auditActionFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.performed_by.toLowerCase().includes(q) ||
        (l.user_email ?? '').toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditActionFilter]);

  const auditTotalPages = Math.max(1, Math.ceil(filteredLogs.length / AUDIT_PAGE_SIZE));
  const currentAuditPage = Math.min(auditPage, auditTotalPages);
  const visibleLogs = filteredLogs.slice(
    (currentAuditPage - 1) * AUDIT_PAGE_SIZE,
    currentAuditPage * AUDIT_PAGE_SIZE,
  );

  if (!actor) return null;

  const canManageStaff = checkPermission('staff:manage');
  const canManageConfig = checkPermission('system_config:manage');

  const executeRoleMutation = async (
    target: CmsUserRecord,
    newRole: UserRole,
    nextPermissions: PermissionKey[],
  ) => {
    try {
      await service.updateStaffRoleAndPermissions(actor, target.id, newRole, nextPermissions);
      showToast('success', `Peran ${target.email} diperbarui menjadi ${newRole}.`);
      await loadAll();
    } catch (err) {
      handleServiceError(err, async () => {
        await executeRoleMutation(target, newRole, nextPermissions);
      });
    }
  };

  const requestRoleChange = (target: CmsUserRecord, newRole: UserRole) => {
    const nextPerms: PermissionKey[] =
      newRole === 'content_editor'
        ? target.permissions.filter((p) => p === 'articles:publish')
        : newRole === 'admin'
          ? target.permissions.filter((p) => p === 'users:profile_photo.read')
          : [];
    setConfirmAction({
      title: 'Ubah Peran Akun',
      message: `Ubah peran ${target.email} dari "${target.role}" menjadi "${newRole}"? Perubahan ini langsung berlaku pada sesi berikutnya dan tercatat di jejak audit.`,
      confirmLabel: 'Simpan Peran',
      tone: 'warning',
      run: () => executeRoleMutation(target, newRole, nextPerms),
    });
  };

  const handleTogglePublishPermission = (target: CmsUserRecord) => {
    const hasPub = target.permissions.includes('articles:publish');
    const nextPerms: PermissionKey[] = hasPub ? [] : ['articles:publish'];
    setConfirmAction({
      title: hasPub ? 'Cabut Izin Terbit' : 'Berikan Izin Terbit',
      message: hasPub
        ? `Cabut izin terbit artikel langsung dari ${target.email}?`
        : `Izinkan ${target.email} menerbitkan artikel langsung ke aplikasi mobile?`,
      confirmLabel: 'Konfirmasi',
      tone: 'primary',
      run: () => executeRoleMutation(target, target.role, nextPerms),
    });
  };

  const handleTogglePhotoPermission = (target: CmsUserRecord) => {
    const hasPhotoRead = target.permissions.includes('users:profile_photo.read');
    const nextPerms: PermissionKey[] = hasPhotoRead ? [] : ['users:profile_photo.read'];
    setConfirmAction({
      title: hasPhotoRead ? 'Cabut Izin Foto Profil' : 'Berikan Izin Foto Profil',
      message: hasPhotoRead
        ? `Cabut izin melihat foto profil pengguna terproteksi dari ${target.email}?`
        : `Izinkan ${target.email} melihat foto profil pengguna secara teraudit?`,
      confirmLabel: 'Konfirmasi',
      tone: 'primary',
      run: () => executeRoleMutation(target, target.role, nextPerms),
    });
  };

  const executeSaveConfig = async (parsedDev: number, cleanBanner: string) => {
    setSavingConfig(true);
    try {
      const updated = await service.updateSystemConfig(actor, {
        atwater_max_deviation_percent: parsedDev,
        global_banner_message: cleanBanner,
      });
      setConfig(updated);
      showToast('success', 'Pengaturan CMS berhasil disimpan.');
    } catch (err) {
      handleServiceError(err, () => executeSaveConfig(parsedDev, cleanBanner));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageConfig) return;
    const parsedDev = Number(atwaterInput);
    if (!Number.isFinite(parsedDev) || parsedDev < 5 || parsedDev > 50) {
      showToast('error', 'Batas deviasi Atwater harus antara 5% hingga 50%.');
      return;
    }
    await executeSaveConfig(parsedDev, bannerInput.trim());
  };

  const handleToggleMaintenance = () => {
    if (!config || !canManageConfig) return;
    const nextMode = !config.maintenance_mode;
    setConfirmAction({
      title: nextMode ? 'Aktifkan Mode Pemeliharaan CMS' : 'Nonaktifkan Mode Pemeliharaan CMS',
      message: nextMode
        ? 'Mode pemeliharaan internal CMS akan diaktifkan. Catatan: aplikasi mobile saat ini belum membaca konfigurasi ini.'
        : 'Kembalikan status operasional CMS ke normal?',
      confirmLabel: nextMode ? 'Aktifkan' : 'Nonaktifkan',
      tone: nextMode ? 'warning' : 'primary',
      run: async () => {
        const updated = await service.updateSystemConfig(actor, { maintenance_mode: nextMode });
        setConfig(updated);
        showToast('success', `Mode pemeliharaan CMS ${nextMode ? 'diaktifkan' : 'dinonaktifkan'}.`);
      },
    });
  };

  const handleExportAuditCsv = () => {
    const headers = ['id', 'waktu_wib', 'aksi', 'pelaku_uid', 'peran_pelaku', 'target', 'rincian'];
    const rows = filteredLogs.map((l) => [
      l.id,
      formatWibDateTime(l.created_at),
      l.action,
      l.performed_by,
      l.actor_role,
      l.user_email || l.entity_id,
      l.details,
    ]);
    const csv = buildSafeCsv(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oopsieeats-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', `${filteredLogs.length} baris log audit diekspor ke CSV.`);
  };

  return (
    <div className="neo-stack">
      <PageHeader
        title="Tim & Audit"
        subtitle="Kelola akses staf, tinjau jejak audit, dan atur validasi katalog."
      />

      <div className="neo-tabs" role="tablist" aria-label="Menu Tim dan Audit">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'team'}
          className={`neo-tab ${activeTab === 'team' ? 'active' : ''}`}
          onClick={() => setActiveTab('team')}
        >
          <KeyRound size={15} aria-hidden="true" />
          <span>Tim Staf Internal</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          className={`neo-tab ${activeTab === 'audit' ? 'active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          <History size={15} aria-hidden="true" />
          <span>Jejak Audit ({auditLogs.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'config'}
          className={`neo-tab ${activeTab === 'config' ? 'active' : ''}`}
          onClick={() => setActiveTab('config')}
        >
          <Settings2 size={15} aria-hidden="true" />
          <span>Pengaturan CMS</span>
        </button>
      </div>

      {/* TAB 1: TIM STAF INTERNAL */}
      {activeTab === 'team' && (
        <section className="neo-card neo-stack" aria-label="Peran dan izin akun">
          <h2 className="neo-section-title" style={{ margin: 0 }}>
            Peran dan izin akun
          </h2>
          {!canManageStaff && (
            <div data-testid="staff-mutation-locked">
              <InlineAlert tone="info">
                Perubahan peran dan izin staf hanya dapat dilakukan oleh Super Admin. Anda dapat melihat daftar tim dalam mode baca.
              </InlineAlert>
            </div>
          )}

          {loading ? (
            <SkeletonBlock height={140} />
          ) : (
            <>
            {!isMobile ? (
            <div className="neo-table-wrap">
              <table className="neo-table">
                <thead>
                  <tr>
                    <th>Nama & Email</th>
                    <th>Peran</th>
                    <th>Status</th>
                    <th>Izin Tambahan</th>
                    <th>Kontrol Super Admin</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const editable = canManageStaff && canChangeRoleOrPermissions(actor, u);
                    const hasPublish = u.permissions.includes('articles:publish');
                    const hasPhotoRead = u.permissions.includes('users:profile_photo.read');
                    return (
                      <tr key={u.id} data-testid={`staff-row-${u.id}`}>
                        <td>
                          <div className="neo-user-cell">
                            <UserAvatar name={u.name} size="sm" />
                            <div className="neo-user-cell-meta">
                              <div className="neo-user-cell-name">{u.name}</div>
                              <div className="neo-user-cell-email">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <RoleBadge role={u.role} />
                        </td>
                        <td>
                          <AccountStatusBadge status={u.status} />
                        </td>
                        <td style={{ fontSize: '0.82rem' }}>
                          {hasPublish ? (
                            <span className="neo-badge neo-badge-lime">Izin Terbit Artikel</span>
                          ) : hasPhotoRead ? (
                            <span className="neo-badge neo-badge-lime">Akses Foto Profil</span>
                          ) : (
                            <span style={{ color: 'var(--neo-ink-muted)' }}>Standar peran</span>
                          )}
                        </td>
                        <td>
                          {u.id === actor.id ? (
                            <span className="neo-badge neo-badge-recess">Akun Sendiri</span>
                          ) : editable ? (
                            <div className="neo-row">
                              <select
                                aria-label={`Ubah peran ${u.email}`}
                                data-testid={`select-role-${u.id}`}
                                className="neo-select"
                                style={{ width: 'auto', minWidth: 150 }}
                                value={u.role}
                                onChange={(e) => requestRoleChange(u, e.target.value as UserRole)}
                              >
                                <option value="user">Pengguna Aplikasi</option>
                                <option value="staff">Staf Makanan</option>
                                <option value="content_editor">Editor Konten</option>
                                <option value="admin">Admin</option>
                                <option value="super_admin">Super Admin</option>
                              </select>
                              {u.role === 'content_editor' && (
                                <button
                                  type="button"
                                  data-testid={`btn-toggle-publish-${u.id}`}
                                  className="neo-btn neo-btn-sm neo-btn-hazard"
                                  onClick={() => handleTogglePublishPermission(u)}
                                >
                                  {hasPublish ? 'Cabut Izin Terbit' : 'Beri Izin Terbit'}
                                </button>
                              )}
                              {u.role === 'admin' && (
                                <button
                                  type="button"
                                  data-testid={`btn-toggle-photo-${u.id}`}
                                  className="neo-btn neo-btn-sm neo-btn-hazard"
                                  onClick={() => handleTogglePhotoPermission(u)}
                                >
                                  {hasPhotoRead ? 'Cabut Izin Foto' : 'Beri Izin Foto'}
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="neo-badge neo-badge-recess">Hanya Baca</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            ) : (
            <div className="neo-mobile-cards" aria-label="Daftar Staf Mobile">
              {users.map((u) => {
                const editable = canManageStaff && canChangeRoleOrPermissions(actor, u);
                const hasPublish = u.permissions.includes('articles:publish');
                const hasPhotoRead = u.permissions.includes('users:profile_photo.read');
                return (
                  <article key={`m-staff-${u.id}`} className="neo-mobile-card-item">
                    <div className="neo-mobile-card-head">
                      <div className="neo-user-cell">
                        <UserAvatar name={u.name} size="sm" />
                        <div className="neo-user-cell-meta">
                          <div className="neo-user-cell-name">{u.name}</div>
                          <div className="neo-user-cell-email">{u.email}</div>
                        </div>
                      </div>
                      <AccountStatusBadge status={u.status} />
                    </div>
                    <div className="neo-mobile-card-meta">
                      <RoleBadge role={u.role} />
                      {hasPublish && <span className="neo-badge neo-badge-lime">Izin Terbit</span>}
                      {hasPhotoRead && <span className="neo-badge neo-badge-lime">Akses Foto Profil</span>}
                    </div>
                    {u.id !== actor.id && editable && (
                      <div className="neo-mobile-card-actions">
                        <select
                          aria-label={`Ubah peran mobile ${u.email}`}
                          className="neo-select"
                          value={u.role}
                          onChange={(e) => requestRoleChange(u, e.target.value as UserRole)}
                        >
                          <option value="user">Pengguna Aplikasi</option>
                          <option value="staff">Staf Makanan</option>
                          <option value="content_editor">Editor Konten</option>
                          <option value="admin">Admin</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                        {u.role === 'content_editor' && (
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm neo-btn-hazard"
                            onClick={() => handleTogglePublishPermission(u)}
                          >
                            {hasPublish ? 'Cabut Izin Terbit' : 'Beri Izin Terbit'}
                          </button>
                        )}
                        {u.role === 'admin' && (
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm neo-btn-hazard"
                            onClick={() => handleTogglePhotoPermission(u)}
                          >
                            {hasPhotoRead ? 'Cabut Izin Foto' : 'Beri Izin Foto'}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            )}
            </>
          )}

          <details className="neo-section-divider" data-testid="rbac-permission-matrix">
            <summary className="neo-permission-summary">Matriks izin peran</summary>
            <p className="neo-muted-sm">Izin bawaan berlaku sesuai peran. Izin delegasi diberikan per akun.</p>
            <div className="neo-table-wrap" tabIndex={0} role="region" aria-label="Matriks izin peran">
              <table className="neo-table neo-permission-table">
                <thead>
                  <tr>
                    <th scope="col">Izin</th>
                    {rolePermissions.map(({ role }) => (
                      <th key={role} scope="col"><RoleBadge role={role} /></th>
                    ))}
                  </tr>
                </thead>
                {Object.entries(permissionGroups).map(([group, permissions]) => (
                  <tbody key={group}>
                    <tr><th scope="rowgroup" colSpan={5}>{group}</th></tr>
                    {Object.entries(permissions).map(([permission, label]) => (
                      <tr key={permission}>
                        <th scope="row">{label}</th>
                        {rolePermissions.map(({ role, defaults }) => {
                          const delegated = (role === 'admin' && permission === 'users:profile_photo.read')
                            || (role === 'content_editor' && permission === 'articles:publish');
                          return (
                            <td key={role}>
                              {defaults.includes(permission as PermissionKey) ? 'Bawaan' : delegated ? 'Delegasi' : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          </details>
        </section>
      )}

      {/* TAB 2: JEJAK AUDIT */}
      {activeTab === 'audit' && (
        <section className="neo-card neo-stack" aria-label="Jejak Audit Permanen">
          <div className="neo-row-between">
            <h2 className="neo-section-title" style={{ margin: 0 }}>
              Jejak Audit Permanen
            </h2>
            <button
              type="button"
              className="neo-btn neo-btn-sm"
              onClick={handleExportAuditCsv}
              disabled={filteredLogs.length === 0}
            >
              <Download size={14} aria-hidden="true" />
              <span>Ekspor Audit CSV</span>
            </button>
          </div>

          <div className="neo-filter-bar">
            <input
              type="search"
              aria-label="Cari catatan audit"
              className="neo-input"
              style={{ flex: '1 1 220px' }}
              placeholder="Cari aksi, pelaku, target email, atau rincian..."
              value={auditSearch}
              onChange={(e) => {
                setAuditSearch(e.target.value);
                setAuditPage(1);
              }}
            />
            <select
              aria-label="Filter jenis aksi audit"
              className="neo-select"
              style={{ width: 'auto', minWidth: 200 }}
              value={auditActionFilter}
              onChange={(e) => {
                setAuditActionFilter(e.target.value);
                setAuditPage(1);
              }}
            >
              <option value="all">Semua Aksi ({auditLogs.length})</option>
              {auditActionOptions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              title="Belum ada log audit yang cocok"
              description="Ubah kata kunci pencarian atau filter jenis aksi."
            />
          ) : (
            <>
            {!isMobile ? (
            <div className="neo-table-wrap">
              <table className="neo-table">
                <thead>
                  <tr>
                    <th>Waktu (WIB)</th>
                    <th>Aksi</th>
                    <th>Pelaku</th>
                    <th>Target</th>
                    <th>Rincian</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLogs.map((log) => (
                    <tr key={log.id} data-testid={`audit-row-${log.action}`}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                        {formatWibDateTime(log.created_at)}
                      </td>
                      <td>
                        <span className="neo-badge neo-badge-recess">{log.action}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span className="neo-mono" style={{ fontSize: '0.78rem' }}>
                            {log.performed_by}
                          </span>
                          {log.actor_role && <RoleBadge role={log.actor_role} />}
                        </div>
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>{log.user_email || log.entity_id}</td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--neo-ink-secondary)' }}>
                        {log.details}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            ) : (
            <div className="neo-mobile-cards" aria-label="Jejak Audit Mobile">
              {visibleLogs.map((log) => (
                <article key={`m-log-${log.id}`} className="neo-mobile-card-item">
                  <div className="neo-mobile-card-head">
                    <span className="neo-badge neo-badge-recess">{log.action}</span>
                    <span className="neo-muted-sm">{formatWibDateTime(log.created_at)}</span>
                  </div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                    Target: {log.user_email || log.entity_id}
                  </div>
                  <div className="neo-muted-sm">{log.details}</div>
                  <div className="neo-mobile-card-meta">
                    {log.actor_role && <RoleBadge role={log.actor_role} />}
                    <span className="neo-mono">{log.performed_by}</span>
                  </div>
                </article>
              ))}
            </div>
            )}
            <PaginationBar
              page={currentAuditPage}
              pageSize={AUDIT_PAGE_SIZE}
              totalItems={filteredLogs.length}
              totalPages={auditTotalPages}
              itemLabel="catatan audit"
              onPageChange={setAuditPage}
            />
            </>
          )}
        </section>
      )}

      {/* TAB 3: PENGATURAN CMS */}
      {activeTab === 'config' && (
        <section className="neo-card neo-stack" aria-label="Pengaturan Global CMS">
          <h2 className="neo-section-title" style={{ margin: 0 }}>
            Pengaturan Global CMS
          </h2>

          {configError && (
            <div className="neo-stack-sm">
              <InlineAlert tone="error">Pengaturan CMS gagal dimuat.</InlineAlert>
              <button type="button" className="neo-btn neo-btn-sm" onClick={() => void loadAll()}>
                Muat Ulang Pengaturan
              </button>
            </div>
          )}
          {!config && loading && <SkeletonBlock height={92} />}
          {config && !configError && (
            <>
            <p className="neo-muted-sm">Status pemeliharaan dan catatan banner belum dibaca oleh aplikasi mobile.</p>

            <form className="neo-stack neo-settings-form" onSubmit={(e) => void handleSaveConfig(e)}>
              <div className="neo-grid-2">
                <div className="neo-field">
                  <label className="neo-label" htmlFor="cfg-atwater">
                    Batas Toleransi Deviasi Atwater (%)
                  </label>
                  <input
                    id="cfg-atwater"
                    type="number"
                    min={5}
                    max={50}
                    className="neo-input"
                    value={atwaterInput}
                    disabled={!canManageConfig}
                    onChange={(e) => setAtwaterInput(e.target.value)}
                  />
                  <FieldHelp>
                    Rentang yang diizinkan: 5% hingga 50% (rekomendasi 30% sesuai validasi aplikasi mobile).
                  </FieldHelp>
                </div>

                <div className="neo-field">
                  <label className="neo-label" htmlFor="cfg-banner">
                    Catatan Banner Internal CMS
                  </label>
                  <input
                    id="cfg-banner"
                    className="neo-input"
                    value={bannerInput}
                    disabled={!canManageConfig}
                    onChange={(e) => setBannerInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="neo-row-between">
                <div className="neo-row">
                  <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>Mode Pemeliharaan CMS:</span>
                  <span
                    className={`neo-badge ${config?.maintenance_mode ? 'neo-badge-alert' : 'neo-badge-green'}`}
                  >
                    {config?.maintenance_mode ? 'Aktif' : 'Normal'}
                  </span>
                </div>

                {canManageConfig && (
                  <div className="neo-row">
                    <button
                      type="button"
                      data-testid="btn-toggle-maintenance"
                      className="neo-btn neo-btn-hazard"
                      onClick={handleToggleMaintenance}
                    >
                      {config?.maintenance_mode ? 'Matikan Pemeliharaan' : 'Aktifkan Pemeliharaan'}
                    </button>
                    <button
                      type="submit"
                      data-testid="btn-save-config"
                      className="neo-btn neo-btn-lime"
                      disabled={savingConfig}
                    >
                      {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}
                    </button>
                  </div>
                )}
              </div>
            </form>
            </>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction?.title ?? ''}
        message={confirmAction?.message ?? ''}
        confirmLabel={confirmAction?.confirmLabel ?? 'Konfirmasi'}
        tone={confirmAction?.tone ?? 'primary'}
        loading={confirmLoading}
        onConfirm={async () => {
          if (!confirmAction) return;
          const action = confirmAction;
          setConfirmLoading(true);
          try {
            await action.run();
            setConfirmAction(null);
          } catch (err) {
            handleServiceError(err, async () => {
              setConfirmLoading(true);
              try {
                await action.run();
                setConfirmAction(null);
              } catch (retryErr) {
                handleServiceError(retryErr);
              } finally {
                setConfirmLoading(false);
              }
            });
          } finally {
            setConfirmLoading(false);
          }
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
