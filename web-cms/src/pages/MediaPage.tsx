import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatWibDateTime, validateImageMagicBytes } from '../core/security';
import {
  isSignedUrlExpired,
  SUPABASE_PUBLIC_MEDIA_BUCKET,
} from '../core/supabase';
import {
  ConfirmDialog,
  EmptyState,
  FieldHelp,
  InlineAlert,
  NeoModal,
  PageHeader,
  SkeletonBlock,
} from '../components/NeoPrimitives';
import { useIsMobileViewport } from '../components/NeoComponents';
import { CmsArticleRecord, CmsMediaRecord } from '../types/models';

export const MediaPage: React.FC = () => {
  const { actor, service, handleServiceError, checkPermission, showToast } = useAuth();
  const isMobile = useIsMobileViewport();

  const [media, setMedia] = useState<CmsMediaRecord[]>([]);
  const [articles, setArticles] = useState<CmsArticleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [previewItem, setPreviewItem] = useState<CmsMediaRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CmsMediaRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [mediaList, articleList] = await Promise.all([
        service.listMedia(actor),
        service.listArticles(actor).catch(() => [] as CmsArticleRecord[]),
      ]);
      setMedia(mediaList);
      setArticles(articleList);
    } catch (err) {
      handleServiceError(err);
    } finally {
      setLoading(false);
    }
  }, [actor, service, handleServiceError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const usedUrls = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const art of articles) {
      if (art.cover_image_url) {
        const list = map.get(art.cover_image_url) ?? [];
        list.push(art.title);
        map.set(art.cover_image_url, list);
      }
    }
    return map;
  }, [articles]);

  if (!actor) return null;

  const canUpload = checkPermission('media:upload');
  const canDelete = checkPermission('media:delete');

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const magic = await validateImageMagicBytes(file);
    if (!magic.valid) {
      setSelectedFile(null);
      setUploadError(magic.message);
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUpload || !selectedFile) return;
    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await service.uploadMedia(actor, {
        name: selectedFile.name,
        type: selectedFile.type || 'image/webp',
        size: selectedFile.size,
        file: selectedFile,
        visibility,
      });
      showToast('success', `Gambar "${uploaded.file_name}" berhasil diunggah.`);
      setSelectedFile(null);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah gambar.';
      setUploadError(msg);
      handleServiceError(err);
    } finally {
      setUploading(false);
    }
  };

  const handleCopyUrl = async (item: CmsMediaRecord) => {
    const url = item.public_url || item.signed_url;
    if (!url) {
      showToast('warning', 'URL belum tersedia. Klik Perbarui URL terlebih dahulu.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('success', 'URL gambar disalin ke clipboard.');
    } catch {
      showToast('error', 'Browser menolak akses clipboard. Coba lagi dari jendela aktif.');
    }
  };

  const handleRefresh = async (item: CmsMediaRecord) => {
    try {
      const refreshed = await service.refreshMediaSignedUrl(actor, item.id);
      setMedia((prev) => prev.map((m) => (m.id === item.id ? refreshed : m)));
      showToast('success', `Tautan akses "${item.file_name}" diperbarui.`);
    } catch (err) {
      handleServiceError(err);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await service.deleteMedia(actor, deleteTarget.id);
      showToast('success', `Aset "${deleteTarget.file_name}" dihapus.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      handleServiceError(err);
    } finally {
      setDeleting(false);
    }
  };

  const deleteRefs = deleteTarget
    ? usedUrls.get(deleteTarget.public_url || deleteTarget.signed_url) ?? []
    : [];

  return (
    <div className="neo-stack">
      <PageHeader
        title="Pustaka Media"
        subtitle="Kelola gambar sampul publik untuk artikel mobile dan aset internal privat CMS."
      />

      {/* Upload Card */}
      {canUpload && (
        <section className="neo-card" aria-label="Unggah Aset Gambar">
          <h2 className="neo-section-title">Unggah Gambar Baru</h2>
          <form className="neo-stack" onSubmit={(e) => void handleUpload(e)}>
            {uploadError && (
              <div data-testid="media-error-banner">
                <InlineAlert tone="error">{uploadError}</InlineAlert>
              </div>
            )}

            <div className="neo-grid-2">
              <div className="neo-field">
                <label className="neo-label" htmlFor="media-file-input">
                  Pilih File Gambar (JPEG, PNG, atau WEBP · Maks 5 MB)
                </label>
                <input
                  id="media-file-input"
                  data-testid="input-media-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="neo-input"
                  onChange={(e) => void handleFilePick(e)}
                />
                <FieldHelp>
                  Signature biner file diperiksa otomatis untuk menolak file non-gambar.
                </FieldHelp>
              </div>

              <div className="neo-field">
                <label className="neo-label" htmlFor="media-visibility">
                  Target Penyimpanan
                </label>
                <select
                  id="media-visibility"
                  className="neo-select"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                >
                  <option value="public">Sampul Publik (untuk Artikel Mobile — URL permanen)</option>
                  <option value="private">Privat Internal CMS (URL bertanda sementara 1 jam)</option>
                </select>
              </div>
            </div>

            {selectedFile && (
              <div className="neo-card-recess neo-row-between" style={{ fontSize: '0.86rem' }}>
                <div>
                  <strong>{selectedFile.name}</strong>
                  <div style={{ color: 'var(--neo-ink-secondary)' }}>
                    {selectedFile.type} · {Math.max(1, Math.round(selectedFile.size / 1024))} KB
                  </div>
                </div>
                <span className="neo-badge neo-badge-green">Signature valid</span>
              </div>
            )}

            <div>
              <button
                type="submit"
                data-testid="btn-upload-media"
                className="neo-btn neo-btn-lime"
                disabled={uploading || !selectedFile}
              >
                <Upload size={16} aria-hidden="true" />
                <span>{uploading ? 'Mengunggah...' : 'Unggah ke Penyimpanan'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Media List */}
      <section className="neo-card neo-stack" aria-label="Daftar Aset Media">
        {loading ? (
          <div data-testid="media-loading" className="neo-stack-sm">
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </div>
        ) : media.length === 0 ? (
          <div data-testid="media-empty">
            <EmptyState
              title="Pustaka media masih kosong"
              description="Unggah gambar sampul publik untuk digunakan pada artikel edukasi mobile."
            />
          </div>
        ) : (
          <>
          {!isMobile ? (
          <div className="neo-table-wrap">
            <table className="neo-table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Akses</th>
                  <th>Pengunggah</th>
                  <th>Diunggah</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {media.map((item) => {
                  const isPublic =
                    item.bucket === SUPABASE_PUBLIC_MEDIA_BUCKET || Boolean(item.public_url);
                  const expired = !isPublic && isSignedUrlExpired(item.signed_url_expires_at);
                  const refs = usedUrls.get(item.public_url || item.signed_url) ?? [];
                  const canDeleteItem =
                    canDelete && (item.uploaded_by === actor.id || actor.role === 'super_admin');

                  return (
                    <tr key={item.id} data-testid={`media-row-${item.id}`}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{item.file_name}</div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--neo-ink-muted)' }}>
                          {item.mime_type} · {Math.max(1, Math.round(item.size_bytes / 1024))} KB
                        </div>
                        {refs.length > 0 && (
                          <span className="neo-badge neo-badge-cobalt" style={{ marginTop: 4 }}>
                            Dipakai {refs.length} artikel
                          </span>
                        )}
                      </td>
                      <td>
                        {isPublic ? (
                          <span className="neo-badge neo-badge-green">Sampul Publik</span>
                        ) : (
                          <span className={`neo-badge ${expired ? 'neo-badge-hazard' : 'neo-badge-recess'}`}>
                            {expired ? 'Privat (Kedaluwarsa)' : 'Privat (1 Jam)'}
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: '0.84rem' }}>{item.uploaded_by_name}</td>
                      <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                        {formatWibDateTime(item.created_at)}
                      </td>
                      <td>
                        <div className="neo-row">
                          {(item.public_url || item.signed_url) && (
                            <button
                              type="button"
                              className="neo-btn neo-btn-sm"
                              onClick={() => setPreviewItem(item)}
                            >
                              <Eye size={14} aria-hidden="true" />
                              <span>Lihat</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm neo-btn-lime"
                            onClick={() => void handleCopyUrl(item)}
                          >
                            <Copy size={14} aria-hidden="true" />
                            <span>Salin URL</span>
                          </button>
                          {!isPublic && (
                            <button
                              type="button"
                              data-testid={`btn-refresh-media-${item.id}`}
                              className="neo-btn neo-btn-sm"
                              onClick={() => void handleRefresh(item)}
                            >
                              <RefreshCw size={14} aria-hidden="true" />
                              <span>Perbarui</span>
                            </button>
                          )}
                          {canDeleteItem && (
                            <button
                              type="button"
                              data-testid={`btn-delete-media-${item.id}`}
                              className="neo-btn neo-btn-sm neo-btn-alert"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              <span>Hapus</span>
                            </button>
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
          <div className="neo-mobile-cards" aria-label="Daftar Media Mobile">
            {media.map((item) => {
              const isPublic =
                item.bucket === SUPABASE_PUBLIC_MEDIA_BUCKET || Boolean(item.public_url);
              const expired = !isPublic && isSignedUrlExpired(item.signed_url_expires_at);
              const refs = usedUrls.get(item.public_url || item.signed_url) ?? [];
              const canDeleteItem =
                canDelete && (item.uploaded_by === actor.id || actor.role === 'super_admin');

              return (
                <article key={`m-${item.id}`} className="neo-mobile-card-item">
                  <div className="neo-mobile-card-head">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, wordBreak: 'break-word' }}>{item.file_name}</div>
                      <div className="neo-muted-sm">
                        {item.mime_type} · {Math.max(1, Math.round(item.size_bytes / 1024))} KB
                      </div>
                    </div>
                    {isPublic ? (
                      <span className="neo-badge neo-badge-green">Sampul Publik</span>
                    ) : (
                      <span className={`neo-badge ${expired ? 'neo-badge-hazard' : 'neo-badge-recess'}`}>
                        {expired ? 'Privat (Kedaluwarsa)' : 'Privat (1 Jam)'}
                      </span>
                    )}
                  </div>
                  <div className="neo-mobile-card-meta">
                    <span>{item.uploaded_by_name}</span>
                    <span>·</span>
                    <span>{formatWibDateTime(item.created_at)}</span>
                    {refs.length > 0 && (
                      <span className="neo-badge neo-badge-cobalt">Dipakai {refs.length} artikel</span>
                    )}
                  </div>
                  <div className="neo-mobile-card-actions">
                    {(item.public_url || item.signed_url) && (
                      <button
                        type="button"
                        className="neo-btn neo-btn-sm"
                        onClick={() => setPreviewItem(item)}
                      >
                        <Eye size={14} aria-hidden="true" />
                        <span>Lihat</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="neo-btn neo-btn-sm neo-btn-lime"
                      onClick={() => void handleCopyUrl(item)}
                    >
                      <Copy size={14} aria-hidden="true" />
                      <span>Salin URL</span>
                    </button>
                    {!isPublic && (
                      <button
                        type="button"
                        className="neo-btn neo-btn-sm"
                        onClick={() => void handleRefresh(item)}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        <span>Perbarui</span>
                      </button>
                    )}
                    {canDeleteItem && (
                      <button
                        type="button"
                        className="neo-btn neo-btn-sm neo-btn-alert"
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          )}
          </>
        )}
      </section>

      {/* Lightbox Image Preview */}
      <NeoModal
        open={previewItem !== null}
        title={previewItem?.file_name ?? 'Pratinjau Gambar'}
        onClose={() => setPreviewItem(null)}
        size="lg"
      >
        {previewItem && (
          <div className="neo-stack">
            <img
              src={previewItem.public_url || previewItem.signed_url}
              alt={previewItem.file_name}
              style={{
                width: '100%',
                maxHeight: '60vh',
                objectFit: 'contain',
                border: 'var(--neo-border)',
                borderRadius: 6,
                background: 'var(--neo-recess)',
              }}
            />
            <div className="neo-row-between" style={{ fontSize: '0.84rem' }}>
              <span>
                {previewItem.mime_type} · {Math.max(1, Math.round(previewItem.size_bytes / 1024))} KB
              </span>
              <button
                type="button"
                className="neo-btn neo-btn-sm neo-btn-lime"
                onClick={() => void handleCopyUrl(previewItem)}
              >
                <Copy size={14} aria-hidden="true" />
                <span>Salin URL</span>
              </button>
            </div>
          </div>
        )}
      </NeoModal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus Aset Media"
        message={
          deleteRefs.length > 0
            ? `Aset "${deleteTarget?.file_name ?? ''}" sedang dipakai oleh artikel: ${deleteRefs.join(', ')}. Jika dihapus, gambar sampul di artikel tersebut tidak akan muncul.`
            : `Hapus permanen "${deleteTarget?.file_name ?? ''}" dari penyimpanan dan Firestore?`
        }
        confirmLabel="Ya, Hapus"
        tone="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
