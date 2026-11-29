import React, { useEffect, useState } from 'react';
import { History, KeyRound, Settings, Shield } from 'lucide-react';
import { AccountStatusBadge, RoleBadge } from '../components/NeoComponents';
import { useAuth } from '../context/AuthContext';
import { CmsAuditLogRecord, CmsSystemConfig, CmsUserRecord } from '../types/models';
import { PermissionKey, UserRole } from '../types/rbac';

export const StaffAccessPage: React.FC = () => {
  const { actor, service, checkPermission, handleServiceError } = useAuth();
  const [users, setUsers] = useState<CmsUserRecord[]>([]);
  const [config, setConfig] = useState<CmsSystemConfig | null>(null);
  const [logs, setLogs] = useState<CmsAuditLogRecord[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canManageStaff = checkPermission('staff:manage');
  const canManageConfig = checkPermission('system_config:manage');
  const canReadAudit = checkPermission('audit_logs:read');

  useEffect(() => {
    if (!actor) return;
    const promises: Promise<void>[] = [];
    if (checkPermission('users:read')) {
      promises.push(service.listUsers(actor).then(setUsers));
    }
    promises.push(service.getSystemConfig(actor).then(setConfig));
    if (canReadAudit) {
      promises.push(service.listAuditLogs(actor).then(setLogs));
    }
    Promise.all(promises).catch(handleServiceError);
  }, [actor, service, checkPermission, canReadAudit, handleServiceError]);

  if (!actor || (!canManageStaff && !canReadAudit)) {
    return (
      <div className="neo-card" role="alert">
        Akses Ditolak: Anda tidak memiliki izin untuk membuka modul Staff, Konfigurasi & Audit Log.
      </div>
    );
  }

  const refreshLogs = async () => {
    if (canReadAudit) {
      const updatedLogs = await service.listAuditLogs(actor);
      setLogs(updatedLogs);
    }
  };

  const handleChangeRole = async (target: CmsUserRecord, nextRole: UserRole) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const updated = await service.updateStaffRoleAndPermissions(
        actor,
        target.id,
        nextRole,
        target.permissions,
      );
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback(`Role ${updated.name} berhasil diubah menjadi ${updated.role}.`);
      await refreshLogs();
    } catch (err) {
      if (err instanceof Error) setErrorMsg(err.message);
    }
  };

  const handleToggleEditorPublish = async (target: CmsUserRecord) => {
    setFeedback(null);
    setErrorMsg(null);
    const hasPublish = target.permissions.includes('articles:publish');
    const nextPermissions: PermissionKey[] = hasPublish ? [] : ['articles:publish'];
    try {
      const updated = await service.updateStaffRoleAndPermissions(
        actor,
        target.id,
        target.role,
        nextPermissions,
      );
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback(
        `Izin 'articles:publish' untuk ${updated.name} ${hasPublish ? 'dicabut' : 'diberikan'}.`,
      );
      await refreshLogs();
    } catch (err) {
      if (err instanceof Error) setErrorMsg(err.message);
    }
  };

  const handleToggleMaintenance = async () => {
    if (!config) return;
    setFeedback(null);
    setErrorMsg(null);
    try {
      const updated = await service.updateSystemConfig(actor, {
        maintenance_mode: !config.maintenance_mode,
      });
      setConfig(updated);
      setFeedback(`Mode pemeliharaan sistem: ${updated.maintenance_mode ? 'AKTIF' : 'NONAKTIF'}.`);
      await refreshLogs();
    } catch (err) {
      if (err instanceof Error) setErrorMsg(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="neo-card">
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>
          Manajemen Staf, Hak Akses Granular, Konfigurasi Sistem & Audit Log
        </h2>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
          Mutasi role staf dan konfigurasi sistem dikunci eksklusif untuk <strong>Super Admin</strong>. Seluruh perubahan tercatat ke <code>cms_audit_logs</code> yang bersifat immutable.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="staff-feedback-banner"
          className="neo-card"
          style={{ background: 'var(--neo-lime)', fontWeight: 800 }}
        >
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          data-testid="staff-error-banner"
          className="neo-card"
          style={{ background: 'var(--neo-alert)', color: '#FFFFFF', fontWeight: 800 }}
        >
          {errorMsg}
        </div>
      )}

      {canManageStaff ? (
        <section className="neo-card" aria-label="Pengelolaan Role dan Permission Staf">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
            <KeyRound size={18} />
            <h3 style={{ margin: 0, fontWeight: 900 }}>
              Otorisasi Role & Granular Permission (Super Admin Only)
            </h3>
          </div>
          <div className="neo-table-wrap">
            <table className="neo-table">
              <thead>
                <tr>
                  <th>Nama & Email</th>
                  <th>Role Saat Ini</th>
                  <th>Status</th>
                  <th>Izin Tambahan</th>
                  <th>Kontrol Super Admin</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === actor.id;
                  return (
                    <tr key={u.id} data-testid={`staff-row-${u.id}`}>
                      <td>
                        <div style={{ fontWeight: 800 }}>{u.name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--neo-ink-secondary)' }}>
                          {u.email}
                        </div>
                      </td>
                      <td>
                        <RoleBadge role={u.role} />
                      </td>
                      <td>
                        <AccountStatusBadge status={u.status} />
                      </td>
                      <td>
                        {u.permissions.length > 0 ? (
                          u.permissions.map((p) => (
                            <span key={p} className="neo-badge neo-badge-lime">
                              {p}
                            </span>
                          ))
                        ) : (
                          <span style={{ fontSize: '0.78rem', color: 'var(--neo-ink-muted)' }}>
                            Default Role
                          </span>
                        )}
                      </td>
                      <td>
                        {isSelf ? (
                          <span className="neo-badge neo-badge-recess">AKUN SENDIRI</span>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <select
                              aria-label={`Ubah role ${u.name}`}
                              data-testid={`select-role-${u.id}`}
                              className="neo-select"
                              style={{ width: 'auto' }}
                              value={u.role}
                              onChange={(e) => void handleChangeRole(u, e.target.value as UserRole)}
                            >
                              <option value="user">user</option>
                              <option value="staff">Staff</option>
<option value="content_editor">content_editor</option>
                              <option value="admin">admin</option>
                              <option value="super_admin">super_admin</option>
                            </select>

                            {u.role === 'content_editor' && (
                              <button
                                type="button"
                                data-testid={`btn-toggle-publish-${u.id}`}
                                className="neo-btn neo-btn-hazard"
                                onClick={() => void handleToggleEditorPublish(u)}
                              >
                                {u.permissions.includes('articles:publish')
                                  ? 'Cabut Izin Publish'
                                  : 'Beri Izin Publish'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <div className="neo-card-recess" data-testid="staff-mutation-locked">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Shield size={18} />
            <strong>Kontrol Role & Permission Staf Terkunci</strong>
          </div>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
            Role Anda (<code>{actor.role}</code>) hanya memiliki akses baca ke Audit Log operasional dan dilarang memodifikasi akun staf atau konfigurasi sistem.
          </p>
        </div>
      )}

      {config && (
        <section className="neo-card" aria-label="Konfigurasi Sistem Global">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <Settings size={18} />
            <h3 style={{ margin: 0, fontWeight: 900 }}>Konfigurasi Sistem (`cms_config/global`)</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <div style={{ fontWeight: 800 }}>
                Mode Pemeliharaan (Maintenance):{' '}
                <span className="neo-badge neo-badge-hazard">
                  {config.maintenance_mode ? 'AKTIF' : 'NONAKTIF'}
                </span>
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--neo-ink-secondary)', marginTop: '0.25rem' }}>
                Toleransi Maksimum Deviasi Atwater: <strong>{config.atwater_max_deviation_percent}%</strong> | Banner:{' '}
                <strong>{config.global_banner_message}</strong>
              </div>
            </div>
            {canManageConfig && (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="number"
                  min={5}
                  max={50}
                  aria-label="Batas Deviasi Atwater (%)"
                  className="neo-input"
                  style={{ width: '90px' }}
                  value={config.atwater_max_deviation_percent}
                  onChange={(e) =>
                    setConfig({ ...config, atwater_max_deviation_percent: Number(e.target.value) })
                  }
                />
                <input
                  type="text"
                  aria-label="Pesan Banner Global"
                  className="neo-input"
                  style={{ width: '240px' }}
                  value={config.global_banner_message}
                  onChange={(e) => setConfig({ ...config, global_banner_message: e.target.value })}
                />
                <button
                  type="button"
                  data-testid="btn-save-config"
                  className="neo-btn neo-btn-lime"
                  onClick={async () => {
                    try {
                      const updated = await service.updateSystemConfig(actor, {
                        atwater_max_deviation_percent: config.atwater_max_deviation_percent,
                        global_banner_message: config.global_banner_message,
                      });
                      setConfig(updated);
                      setFeedback('Konfigurasi sistem berhasil disimpan.');
                      await refreshLogs();
                    } catch (err) {
                      if (err instanceof Error) setErrorMsg(err.message);
                    }
                  }}
                >
                  Simpan Config
                </button>
                <button
                  type="button"
                  data-testid="btn-toggle-maintenance"
                  className="neo-btn neo-btn-tangerine"
                  onClick={() => void handleToggleMaintenance()}
                >
                  Toggle Mode Maintenance
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {canReadAudit && (
        <section className="neo-card" aria-label="Immutable Audit Logs">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
            <History size={18} />
            <h3 style={{ margin: 0, fontWeight: 900 }}>
              Immutable Audit Log (`cms_audit_logs` — {logs.length} Entri)
            </h3>
          </div>
          <div className="neo-table-wrap">
            <table className="neo-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Aksi</th>
                  <th>Entitas Target</th>
                  <th>Aktor</th>
                  <th>Detail Perubahan</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} data-testid={`audit-row-${log.action}`}>
                    <td>{log.created_at.slice(0, 19).replace('T', ' ')}</td>
                    <td>
                      <span className="neo-badge neo-badge-recess">{log.action}</span>
                    </td>
                    <td style={{ fontWeight: 800 }}>
                      {log.entity_type}: <code>{log.entity_id}</code>
                    </td>
                    <td>
                      {log.user_email ?? log.performed_by}
                    </td>
                    <td>{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
