import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, Eye } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canManageTargetUser } from '../core/rbac';
import { formatWibDateTime } from '../core/security';
import { AccountStatusBadge, RoleBadge } from '../components/NeoComponents';
import {
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  NeoModal,
  PageHeader,
  SkeletonBlock,
} from '../components/NeoPrimitives';
import { CmsUserRecord } from '../types/models';

export const UsersPage: React.FC = () => {
  const {
    actor,
    service,
    handleServiceError,
    checkPermission,
    showToast,
    moduleFilter,
    clearModuleFilter,
  } = useAuth();

  const [users, setUsers] = useState<CmsUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [inspectTarget, setInspectTarget] = useState<CmsUserRecord | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<CmsUserRecord | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendError, setSuspendError] = useState<string | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<CmsUserRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (
      moduleFilter === 'pending_profile' ||
      moduleFilter === 'suspended' ||
      moduleFilter === 'active' ||
      moduleFilter === 'deleted'
    ) {
      setStatusFilter(moduleFilter);
      clearModuleFilter();
    }
  }, [moduleFilter, clearModuleFilter]);

  const loadUsers = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const list = await service.listUsers(actor);
      setUsers(list);
    } catch (err) {
      handleServiceError(err);
    } finally {
      setLoading(false);
    }
  }, [actor, service, handleServiceError]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter, statusFilter]);

  if (!actor) return null;

  const canSuspend = checkPermission('users:suspend');

  const executeSuspension = async (target: CmsUserRecord, suspend: boolean, reason: string) => {
    setSubmitting(true);
    try {
      await service.setUserSuspension(actor, target.id, suspend, reason);
      showToast(
        'success',
        suspend
          ? `Akun ${target.email} berhasil ditangguhkan.`
          : `Akun ${target.email} diaktifkan kembali.`,
      );
      setSuspendTarget(null);
      setSuspendReason('');
      setSuspendError(null);
      setReactivateTarget(null);
      await loadUsers();
    } catch (err) {
      handleServiceError(err, async () => {
        await executeSuspension(target, suspend, reason);
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    if (suspendReason.trim().length < 4) {
      setSuspendError('Alasan penangguhan wajib diisi minimal 4 karakter.');
      return;
    }
    setSuspendError(null);
    await executeSuspension(suspendTarget, true, suspendReason.trim());
  };

  return (
    <div className="neo-stack">
      <PageHeader
        title="Pengguna Aplikasi"
        subtitle="Pantau status akun pengguna mobile OopsieEats. Penangguhan dan aktivasi tercatat di jejak audit."
      />

      <section className="neo-card neo-stack" aria-label="Daftar Pengguna">
        <div className="neo-filter-bar">
          <input
            type="search"
            data-testid="input-user-search"
            aria-label="Cari nama atau email pengguna"
            className="neo-input"
            style={{ flex: '1 1 220px' }}
            placeholder="Cari nama, email, atau ID akun..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <select
            data-testid="select-role-filter"
            aria-label="Filter peran pengguna"
            className="neo-select"
            style={{ width: 'auto', minWidth: 160 }}
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
          >
            <option value="all">Semua Peran</option>
            <option value="user">Pengguna Aplikasi</option>
            <option value="staff">Staf Makanan</option>
            <option value="content_editor">Editor Konten</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super Admin</option>
          </select>

          <select
            data-testid="select-status-filter"
            aria-label="Filter status akun"
            className="neo-select"
            style={{ width: 'auto', minWidth: 180 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">Semua Status ({users.length})</option>
            <option value="active">Aktif</option>
            <option value="pending_profile">Profil Belum Lengkap</option>
            <option value="suspended">Ditangguhkan</option>
            <option value="deleted">Dihapus</option>
          </select>
        </div>

        {loading ? (
          <div className="neo-stack-sm">
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </div>
        ) : filteredUsers.length === 0 ? (
          <EmptyState
            title="Tidak ada pengguna yang cocok"
            description="Ubah kata kunci pencarian atau filter status untuk melihat daftar pengguna."
            actionLabel="Reset Filter"
            onAction={() => {
              setSearch('');
              setRoleFilter('all');
              setStatusFilter('all');
            }}
          />
        ) : (
          <div className="neo-table-wrap">
            <table className="neo-table">
              <thead>
                <tr>
                  <th>Pengguna</th>
                  <th>Peran</th>
                  <th>Status</th>
                  <th>Terdaftar</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const manageable = canSuspend && canManageTargetUser(actor, u);
                  return (
                    <tr key={u.id} data-testid={`user-row-${u.id}`}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{u.name}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--neo-ink-secondary)' }}>
                          {u.email}
                        </div>
                      </td>
                      <td>
                        <RoleBadge role={u.role} />
                      </td>
                      <td>
                        <AccountStatusBadge status={u.status} />
                      </td>
                      <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                        {formatWibDateTime(u.created_at)}
                      </td>
                      <td>
                        <div className="neo-row">
                          <button
                            type="button"
                            data-testid={`btn-inspect-${u.id}`}
                            className="neo-btn neo-btn-sm"
                            onClick={() => setInspectTarget(u)}
                          >
                            <Eye size={14} aria-hidden="true" />
                            <span>Detail</span>
                          </button>

                          {manageable ? (
                            u.status === 'suspended' ? (
                              <button
                                type="button"
                                data-testid={`btn-activate-${u.id}`}
                                className="neo-btn neo-btn-sm neo-btn-green"
                                onClick={() => setReactivateTarget(u)}
                              >
                                <CheckCircle2 size={14} aria-hidden="true" />
                                <span>Aktifkan</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                data-testid={`btn-suspend-${u.id}`}
                                className="neo-btn neo-btn-sm neo-btn-alert"
                                onClick={() => {
                                  setSuspendTarget(u);
                                  setSuspendReason('');
                                  setSuspendError(null);
                                }}
                              >
                                <Ban size={14} aria-hidden="true" />
                                <span>Tangguhkan</span>
                              </button>
                            )
                          ) : (
                            <span className="neo-badge neo-badge-recess" data-testid={`locked-user-${u.id}`}>
                              Dilindungi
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
        )}
      </section>

      {/* Detail Modal */}
      <NeoModal
        open={inspectTarget !== null}
        title="Detail Akun Pengguna"
        onClose={() => setInspectTarget(null)}
      >
        {inspectTarget && (
          <div className="neo-stack">
            <div className="neo-card-recess neo-stack-sm" style={{ fontSize: '0.88rem' }}>
              <div>
                <strong>Nama:</strong> {inspectTarget.name}
              </div>
              <div>
                <strong>Email:</strong> {inspectTarget.email}
              </div>
              <div>
                <strong>ID Akun:</strong> <span className="neo-mono">{inspectTarget.id}</span>
              </div>
              <div className="neo-row">
                <RoleBadge role={inspectTarget.role} />
                <AccountStatusBadge status={inspectTarget.status} />
              </div>
              <div>
                <strong>Profil Mobile:</strong>{' '}
                {inspectTarget.is_profile_complete ? 'Lengkap' : 'Belum Lengkap'}
              </div>
              {inspectTarget.deactivation_reason && (
                <InlineAlert tone="warning" title="Alasan Penangguhan">
                  {inspectTarget.deactivation_reason}
                </InlineAlert>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <button
                type="button"
                data-testid="btn-close-user-modal"
                className="neo-btn"
                onClick={() => setInspectTarget(null)}
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </NeoModal>

      {/* Suspend Modal */}
      <NeoModal
        open={suspendTarget !== null}
        title="Tangguhkan Akun Pengguna"
        subtitle={suspendTarget ? `Target: ${suspendTarget.email}` : undefined}
        onClose={() => setSuspendTarget(null)}
        closeDisabled={submitting}
      >
        <form className="neo-stack" onSubmit={(e) => void handleConfirmSuspend(e)}>
          {suspendError && <InlineAlert tone="error">{suspendError}</InlineAlert>}
          <div className="neo-field">
            <label className="neo-label" htmlFor="suspend-reason-input">
              Alasan Penangguhan (Minimal 4 karakter)
            </label>
            <textarea
              id="suspend-reason-input"
              data-testid="input-suspend-reason"
              className="neo-textarea"
              rows={3}
              value={suspendReason}
              onChange={(e) => {
                setSuspendReason(e.target.value);
                setSuspendError(null);
              }}
              placeholder="Tuliskan alasan operasional penangguhan akun..."
              required
            />
          </div>
          <div className="neo-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="neo-btn"
              disabled={submitting}
              onClick={() => setSuspendTarget(null)}
            >
              Batal
            </button>
            <button
              type="submit"
              data-testid="btn-confirm-suspend"
              className="neo-btn neo-btn-alert"
              disabled={submitting}
            >
              {submitting ? 'Memproses...' : 'Konfirmasi Tangguhkan'}
            </button>
          </div>
        </form>
      </NeoModal>

      {/* Reactivate Confirm */}
      <ConfirmDialog
        open={reactivateTarget !== null}
        title="Aktifkan Kembali Akun"
        message={`Aktifkan kembali akun ${reactivateTarget?.email ?? ''}? Pengguna akan dapat masuk kembali ke aplikasi mobile.`}
        confirmLabel="Ya, Aktifkan"
        tone="primary"
        loading={submitting}
        onConfirm={() => {
          if (reactivateTarget) {
            void executeSuspension(reactivateTarget, false, '');
          }
        }}
        onCancel={() => setReactivateTarget(null)}
      />
    </div>
  );
};
