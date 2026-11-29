import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, Search, ShieldOff } from 'lucide-react';
import { AccountStatusBadge, RoleBadge } from '../components/NeoComponents';
import { useAuth } from '../context/AuthContext';
import { canManageTargetUser } from '../core/rbac';
import { CmsUserRecord } from '../types/models';
import { AccountStatus, UserRole } from '../types/rbac';

export const UsersPage: React.FC = () => {
  const { actor, service, checkPermission, handleServiceError } = useAuth();
  const [users, setUsers] = useState<CmsUserRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccountStatus>('ALL');
  const [selectedUser, setSelectedUser] = useState<CmsUserRecord | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<CmsUserRecord | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!actor || !checkPermission('users:read')) return;
    service
      .listUsers(actor)
      .then(setUsers)
      .catch(handleServiceError);
  }, [actor, service, checkPermission, handleServiceError]);

  if (!actor || !checkPermission('users:read')) {
    return (
      <div className="neo-card" role="alert">
        Akses Ditolak: Anda tidak memiliki izin untuk membuka User Management.
      </div>
    );
  }

  const filtered = users.filter((u) => {
    const matchSearch =
      u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchRole = roleFilter === 'ALL' || u.role === roleFilter;
    const matchStatus = statusFilter === 'ALL' || u.status === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });

  const handleConfirmSuspend = async () => {
    if (!suspendTarget) return;
    try {
      const updated = await service.setUserSuspension(actor, suspendTarget.id, true, suspendReason);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback(`Akun ${updated.name} berhasil ditangguhkan.`);
      setSuspendTarget(null);
      setSuspendReason('');
    } catch (err) {
      handleServiceError(err);
    }
  };

  const handleActivateUser = async (target: CmsUserRecord) => {
    try {
      const updated = await service.setUserSuspension(actor, target.id, false, '');
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setFeedback(`Akun ${updated.name} berhasil diaktifkan kembali.`);
    } catch (err) {
      handleServiceError(err);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="neo-card">
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>
          Manajemen Pengguna & Hirarki Status Akun
        </h2>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
          Admin hanya dapat mengelola akun konsumen (<code>role: user</code>). Pengelolaan akun staf dan Super Admin dikunci di tingkat RBAC & Firestore Rules.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="user-action-feedback"
          className="neo-card"
          style={{ background: 'var(--neo-lime)', fontWeight: 800 }}
        >
          {feedback}
        </div>
      )}

      <div className="neo-card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
        <div>
          <label htmlFor="user-search" className="neo-label">
            Cari Nama / Email
          </label>
          <div style={{ position: 'relative' }}>
            <input
              id="user-search"
              data-testid="input-user-search"
              type="text"
              className="neo-input"
              placeholder="Ketik nama atau email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <Search size={16} style={{ position: 'absolute', right: '0.75rem', top: '0.75rem' }} />
          </div>
        </div>

        <div>
          <label htmlFor="filter-role" className="neo-label">
            Filter Role
          </label>
          <select
            id="filter-role"
            data-testid="select-role-filter"
            className="neo-select"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)}
          >
            <option value="ALL">Semua Role</option>
            <option value="user">Consumer User</option>
            <option value="staff">Staff</option>
<option value="content_editor">Content Editor</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super Admin</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-status" className="neo-label">
            Filter Status Akun
          </label>
          <select
            id="filter-status"
            data-testid="select-status-filter"
            className="neo-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | AccountStatus)}
          >
            <option value="ALL">Semua Status</option>
            <option value="active">Active</option>
            <option value="pending_profile">Pending Profile</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
      </div>

      <div className="neo-table-wrap">
        <table className="neo-table">
          <thead>
            <tr>
              <th>Nama & Email</th>
              <th>Role</th>
              <th>Status Akun</th>
              <th>Terdaftar</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => {
              const allowedToMutate = canManageTargetUser(actor, u);
              return (
                <tr key={u.id} data-testid={`user-row-${u.id}`}>
                  <td>
                    <div style={{ fontWeight: 800 }}>{u.name}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--neo-ink-secondary)' }}>{u.email}</div>
                  </td>
                  <td>
                    <RoleBadge role={u.role} />
                  </td>
                  <td>
                    <AccountStatusBadge status={u.status} />
                  </td>
                  <td>{u.created_at.slice(0, 10)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        data-testid={`btn-inspect-${u.id}`}
                        className="neo-btn"
                        onClick={() => setSelectedUser(u)}
                      >
                        <Eye size={14} />
                        <span>Detail</span>
                      </button>

                      {allowedToMutate ? (
                        u.status === 'suspended' ? (
                          <button
                            type="button"
                            data-testid={`btn-activate-${u.id}`}
                            className="neo-btn neo-btn-green"
                            onClick={() => void handleActivateUser(u)}
                          >
                            <CheckCircle2 size={14} />
                            <span>Aktifkan</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`btn-suspend-${u.id}`}
                            className="neo-btn neo-btn-alert"
                            onClick={() => {
                              setSuspendTarget(u);
                              setSuspendReason('');
                            }}
                          >
                            <ShieldOff size={14} />
                            <span>Tangguhkan</span>
                          </button>
                        )
                      ) : (
                        <span className="neo-badge neo-badge-recess" data-testid={`locked-user-${u.id}`}>
                          TERKUNCI RBAC
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedUser && (
        <div className="neo-modal-backdrop" role="dialog" aria-label="Detail Akun Pengguna">
          <div className="neo-modal">
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>Rincian Akun (Non-Sensitif)</h3>
            <div className="neo-card-recess" style={{ marginBottom: '1rem' }}>
              <p style={{ margin: '0.3rem 0' }}>
                <strong>ID Dokumen:</strong> <code>{selectedUser.id}</code>
              </p>
              <p style={{ margin: '0.3rem 0' }}>
                <strong>Nama Lengkap:</strong> {selectedUser.name}
              </p>
              <p style={{ margin: '0.3rem 0' }}>
                <strong>Email:</strong> {selectedUser.email}
              </p>
              <p style={{ margin: '0.3rem 0' }}>
                <strong>Kelengkapan Biodata:</strong>{' '}
                {selectedUser.is_profile_complete ? 'Lengkap' : 'Belum Lengkap'}
              </p>
              {selectedUser.deactivation_reason && (
                <p style={{ margin: '0.3rem 0', color: 'var(--neo-alert)', fontWeight: 800 }}>
                  <strong>Alasan Penangguhan:</strong> {selectedUser.deactivation_reason}
                </p>
              )}
            </div>
            <button
              type="button"
              data-testid="btn-close-user-modal"
              className="neo-btn neo-btn-hazard"
              onClick={() => setSelectedUser(null)}
            >
              Tutup Detail
            </button>
          </div>
        </div>
      )}

      {suspendTarget && (
        <div className="neo-modal-backdrop" role="dialog" aria-label="Konfirmasi Penangguhan Akun">
          <div className="neo-modal">
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>
              Tangguhkan Akun: {suspendTarget.name}
            </h3>
            <p style={{ fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
              Tindakan ini akan mengatur <code>status = &apos;suspended&apos;</code> dan{' '}
              <code>is_active = false</code> serta memblokir akses login pengguna tersebut.
            </p>
            <div style={{ marginBottom: '1rem' }}>
              <label htmlFor="suspend-reason-input" className="neo-label">
                Alasan Penangguhan (Wajib)
              </label>
              <textarea
                id="suspend-reason-input"
                data-testid="input-suspend-reason"
                className="neo-textarea"
                rows={3}
                placeholder="Contoh: Aktivitas mencurigakan atau pelanggaran kebijakan..."
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="neo-btn"
                onClick={() => setSuspendTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                data-testid="btn-confirm-suspend"
                className="neo-btn neo-btn-alert"
                onClick={() => void handleConfirmSuspend()}
              >
                Konfirmasi Tangguhkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
