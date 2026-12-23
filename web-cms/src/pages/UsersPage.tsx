import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Camera, CheckCircle2, Eye, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canManageTargetUser } from '../core/rbac';
import { formatWibDateTime, isSafeHttpsUrl, sanitizeSearchQuery } from '../core/security';
import { isSupabaseConfigured, PROFILE_PHOTO_SIGNED_TTL_SECONDS } from '../core/supabase';
import { AccountStatusBadge, PaginationBar, RoleBadge, UserAvatar, useIsMobileViewport } from '../components/NeoComponents';
import {
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  NeoModal,
  PageHeader,
  SkeletonBlock,
} from '../components/NeoPrimitives';
import { CmsUserRecord } from '../types/models';

const USERS_PAGE_SIZE = 15;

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
  const isMobile = useIsMobileViewport(900);

  const [users, setUsers] = useState<CmsUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const [inspectTarget, setInspectTarget] = useState<CmsUserRecord | null>(null);
  const photoRequest = useRef(0);
  const [photoState, setPhotoState] = useState<{
    loading: boolean;
    url: string | null;
    expiresAt: string | null;
    source: 'signed_storage' | 'verified_url' | null;
    error: string | null;
    empty: boolean;
  }>({ loading: false, url: null, expiresAt: null, source: null, error: null, empty: false });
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
      setPage(1);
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

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / USERS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedUsers = useMemo(
    () => filteredUsers.slice((safePage - 1) * USERS_PAGE_SIZE, safePage * USERS_PAGE_SIZE),
    [filteredUsers, safePage],
  );

  const canReadPhotos = checkPermission('users:profile_photo.read');
  const [rowPhotoUrls, setRowPhotoUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!canReadPhotos || pagedUsers.length === 0) {
      setRowPhotoUrls({});
      return;
    }
    let cancelled = false;
    const direct: Record<string, string> = {};
    const toSign: Array<{ targetUserId: string; storagePath: string }> = [];
    for (const u of pagedUsers) {
      if (u.photo_path) {
        toSign.push({ targetUserId: u.id, storagePath: u.photo_path });
      } else if (u.photo_url && isSafeHttpsUrl(u.photo_url)) {
        direct[u.id] = u.photo_url;
      }
    }
    setRowPhotoUrls(direct);
    if (toSign.length === 0 || !isSupabaseConfigured || !actor || !service.getUserProfilePhotoUrlsBatch) return;
    service
      .getUserProfilePhotoUrlsBatch(actor, toSign, PROFILE_PHOTO_SIGNED_TTL_SECONDS)
      .then((signed) => {
        if (cancelled) return;
        const merged = { ...direct };
        for (const [uid, entry] of Object.entries(signed)) merged[uid] = entry.url;
        setRowPhotoUrls(merged);
      })
      .catch(() => {
        /* fallback ke inisial jika gagal */
      });
    return () => {
      cancelled = true;
    };
  }, [pagedUsers, canReadPhotos, actor, service]);

  const loadInspectPhoto = useCallback(
    async (target: CmsUserRecord) => {
      if (!actor) return;
      const request = ++photoRequest.current;
      setPhotoState({ loading: true, url: null, expiresAt: null, source: null, error: null, empty: false });
      try {
        const res = await service.getUserProfilePhotoUrl(actor, target.id);
        if (request !== photoRequest.current) return;
        if (!res) {
          setPhotoState({ loading: false, url: null, expiresAt: null, source: null, error: null, empty: true });
        } else {
          setPhotoState({
            loading: false,
            url: res.url,
            expiresAt: res.expiresAt,
            source: res.source,
            error: null,
            empty: false,
          });
        }
      } catch (err) {
        if (request !== photoRequest.current) return;
        setPhotoState({
          loading: false,
          url: null,
          expiresAt: null,
          source: null,
          error: err instanceof Error ? err.message : 'Gagal memuat foto profil terproteksi.',
          empty: false,
        });
      }
    },
    [actor, service],
  );

  useEffect(() => {
    if (inspectTarget && canReadPhotos) void loadInspectPhoto(inspectTarget);
    return () => { photoRequest.current += 1; };
  }, [inspectTarget, canReadPhotos, loadInspectPhoto]);

  const closeProfile = () => {
    photoRequest.current += 1;
    setInspectTarget(null);
    setPhotoState({ loading: false, url: null, expiresAt: null, source: null, error: null, empty: false });
  };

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
            maxLength={120}
            onChange={(e) => {
              setSearch(sanitizeSearchQuery(e.target.value));
              setPage(1);
            }}
          />

          <select
            data-testid="select-role-filter"
            aria-label="Filter peran pengguna"
            className="neo-select"
            style={{ width: 'auto', minWidth: 160 }}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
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
              setPage(1);
            }}
          />
        ) : (
          <>
          {!isMobile ? (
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
                {pagedUsers.map((u) => {
                  const manageable = canSuspend && canManageTargetUser(actor, u);
                  return (
                    <tr key={u.id} data-testid={`user-row-${u.id}`}>
                      <td>
                        <div className="neo-user-cell">
                          <UserAvatar name={u.name} size="sm" photoUrl={rowPhotoUrls[u.id]} />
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
          ) : (
          <div className="neo-mobile-cards" aria-label="Daftar Pengguna Mobile">
            {pagedUsers.map((u) => {
              const manageable = canSuspend && canManageTargetUser(actor, u);
              return (
                <article key={`m-${u.id}`} className="neo-mobile-card-item">
                  <div className="neo-mobile-card-head">
                    <div className="neo-user-cell">
                      <UserAvatar name={u.name} size="sm" photoUrl={rowPhotoUrls[u.id]} />
                      <div className="neo-user-cell-meta">
                        <div className="neo-user-cell-name">{u.name}</div>
                        <div className="neo-user-cell-email">{u.email}</div>
                      </div>
                    </div>
                    <AccountStatusBadge status={u.status} />
                  </div>
                  <div className="neo-mobile-card-meta">
                    <RoleBadge role={u.role} />
                    <span>Terdaftar {formatWibDateTime(u.created_at)}</span>
                  </div>
                  <div className="neo-mobile-card-actions">
                    <button
                      type="button"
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
                          className="neo-btn neo-btn-sm neo-btn-green"
                          onClick={() => setReactivateTarget(u)}
                        >
                          <CheckCircle2 size={14} aria-hidden="true" />
                          <span>Aktifkan</span>
                        </button>
                      ) : (
                        <button
                          type="button"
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
                      <span className="neo-badge neo-badge-recess">Dilindungi</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          )}

          <PaginationBar
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredUsers.length}
            pageSize={USERS_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="pengguna"
          />
          </>
        )}
      </section>

      {/* Detail Modal */}
      <NeoModal
        open={inspectTarget !== null}
        title="Detail Akun Pengguna"
        onClose={closeProfile}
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

            <div className="neo-card-recess neo-stack-sm" data-testid="user-profile-photo-section">
              <div className="neo-row-between">
                <strong style={{ fontSize: '0.86rem' }}>Foto Profil Pengguna</strong>
                {checkPermission('users:profile_photo.read') ? (
                  <span className="neo-badge neo-badge-lime">Akses Teraudit</span>
                ) : (
                  <span className="neo-badge neo-badge-recess">Terbatas</span>
                )}
              </div>

              {!checkPermission('users:profile_photo.read') ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', color: 'var(--neo-ink-secondary)' }}>
                  <Lock size={14} aria-hidden="true" />
                  <span>Akun Anda memerlukan izin melihat foto profil privat.</span>
                </div>
              ) : photoState.url ? (
                <div className="neo-row" style={{ alignItems: 'center', gap: 14 }}>
                  <img
                    src={photoState.url}
                    alt={`Foto profil ${inspectTarget.name}`}
                    data-testid="user-profile-photo-img"
                    referrerPolicy="no-referrer"
                    style={{
                      width: 120,
                      height: 120,
                      objectFit: 'cover',
                      borderRadius: 'var(--neo-radius)',
                      border: 'var(--neo-border)',
                      background: 'var(--neo-canvas)',
                    }}
                  />
                  <div style={{ fontSize: '0.78rem', color: 'var(--neo-ink-secondary)' }}>
                    {photoState.source === 'signed_storage'
                      ? `Tautan sementara berlaku hingga ${formatWibDateTime(photoState.expiresAt)}`
                      : 'Foto profil dari akun Google pengguna'}
                  </div>
                </div>
              ) : photoState.empty ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--neo-ink-secondary)' }}>
                  Pengguna belum mengunggah foto profil khusus.
                </div>
              ) : photoState.loading ? (
                <div data-testid="user-profile-photo-loading" className="neo-row" style={{ gap: 14 }}>
                  <SkeletonBlock height={120} width="120px" />
                  <span style={{ fontSize: '0.8rem', color: 'var(--neo-ink-secondary)' }}>Memuat foto profil…</span>
                </div>
              ) : (
                <div className="neo-stack-sm">
                  {photoState.error && <InlineAlert tone="error">{photoState.error}</InlineAlert>}
                  <div>
                    <button
                      type="button"
                      data-testid="btn-load-user-photo"
                      className="neo-btn neo-btn-sm"
                      onClick={() => void loadInspectPhoto(inspectTarget)}
                    >
                      <Camera size={14} aria-hidden="true" />
                      <span>Coba Muat Ulang</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div style={{ textAlign: 'right' }}>
              <button
                type="button"
                data-testid="btn-close-user-modal"
                className="neo-btn"
                onClick={closeProfile}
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
