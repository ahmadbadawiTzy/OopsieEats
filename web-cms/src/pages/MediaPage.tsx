import React, { useEffect, useState } from 'react';
import { Copy, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSignedUrlExpired, SUPABASE_MEDIA_BUCKET } from '../core/supabase';
import { CmsMediaRecord } from '../types/models';

export const MediaPage: React.FC = () => {
  const { actor, service, checkPermission, handleServiceError } = useAuth();
  const [mediaList, setMediaList] = useState<CmsMediaRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState('ilustrasi-piring-sehat.webp');
  const [mimeType, setMimeType] = useState('image/webp');
  const [sizeBytes, setSizeBytes] = useState('320000');
  const [expiredIds, setExpiredIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!actor || !checkPermission('media:upload')) {
      setLoading(false);
      return;
    }
    setLoading(true);
    service
      .listMedia(actor)
      .then(setMediaList)
      .catch(handleServiceError)
      .finally(() => setLoading(false));
  }, [actor, service, checkPermission, handleServiceError]);

  if (!actor || !checkPermission('media:upload')) {
    return (
      <div className="neo-card" role="alert">
        Akses Ditolak: Anda tidak memiliki izin mengelola Media Storage.
      </div>
    );
  }

  const canDeleteMedia = checkPermission('media:delete');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    if (file) {
      setFileName(file.name);
      setMimeType(file.type || 'application/octet-stream');
      setSizeBytes(String(file.size));
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    try {
      const uploaded = await service.uploadMedia(actor, {
        name: selectedFile?.name ?? fileName,
        type: selectedFile?.type ?? mimeType,
        size: selectedFile?.size ?? Number(sizeBytes),
        file: selectedFile ?? undefined,
      });
      setMediaList((prev) => [uploaded, ...prev]);
      setSelectedFile(null);
      setFeedback(`File "${uploaded.file_name}" berhasil diunggah ke bucket privat ${SUPABASE_MEDIA_BUCKET}.`);
    } catch (err) {
      if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        handleServiceError(err);
      }
    }
  };

  const handleRefreshSignedUrl = async (id: string) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      const refreshed = await service.refreshMediaSignedUrl(actor, id);
      setMediaList((prev) => prev.map((m) => (m.id === id ? refreshed : m)));
      setExpiredIds((prev) => ({ ...prev, [id]: false }));
      setFeedback(`Signed URL untuk "${refreshed.file_name}" berhasil diperbarui (TTL 1 jam).`);
    } catch (err) {
      if (err instanceof Error) setErrorMsg(err.message);
      else handleServiceError(err);
    }
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    setErrorMsg(null);
    try {
      await service.deleteMedia(actor, id);
      setMediaList((prev) => prev.filter((m) => m.id !== id));
      setFeedback('Aset media berhasil dihapus.');
    } catch (err) {
      if (err instanceof Error) setErrorMsg(err.message);
      else handleServiceError(err);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="neo-card">
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>
          Manajemen Aset Media Privat (Supabase Storage: <code>{SUPABASE_MEDIA_BUCKET}</code>)
        </h2>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
          Bucket bersifat privat. Akses menggunakan Signed URL berbatas waktu (TTL 1 jam) di path{' '}
          <code>cms-media/&#123;uid&#125;/...</code> dengan validasi MIME (JPG/PNG/WEBP) dan batas 5 MB.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          data-testid="media-feedback-banner"
          className="neo-card"
          style={{ background: 'var(--neo-lime)', fontWeight: 800 }}
        >
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          data-testid="media-error-banner"
          className="neo-card"
          style={{ background: 'var(--neo-alert)', color: '#FFFFFF', fontWeight: 800 }}
        >
          {errorMsg}
        </div>
      )}

      <form className="neo-card" onSubmit={(e) => void handleUpload(e)}>
        <h3 style={{ marginTop: 0, fontWeight: 900 }}>Unggah Aset Gambar Baru</h3>
        <div style={{ marginBottom: '0.9rem' }}>
          <label htmlFor="media-file-picker" className="neo-label">
            Pilih File Gambar (JPG / PNG / WEBP, maks 5 MB)
          </label>
          <input
            id="media-file-picker"
            data-testid="input-media-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="neo-input"
            onChange={handleFileChange}
          />
        </div>
        <div className="neo-grid-4" style={{ marginBottom: '0.9rem' }}>
          <div>
            <label htmlFor="media-name" className="neo-label">
              Nama File
            </label>
            <input
              id="media-name"
              data-testid="input-media-name"
              type="text"
              required
              className="neo-input"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="media-mime" className="neo-label">
              Tipe MIME
            </label>
            <input
              id="media-mime"
              data-testid="input-media-mime"
              type="text"
              required
              className="neo-input"
              value={mimeType}
              onChange={(e) => setMimeType(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="media-size" className="neo-label">
              Ukuran File (Bytes)
            </label>
            <input
              id="media-size"
              data-testid="input-media-size"
              type="number"
              required
              className="neo-input"
              value={sizeBytes}
              onChange={(e) => setSizeBytes(e.target.value)}
            />
          </div>
        </div>
        <button type="submit" data-testid="btn-upload-media" className="neo-btn neo-btn-lime">
          <UploadCloud size={16} />
          <span>Unggah ke Supabase Storage</span>
        </button>
      </form>

      <div className="neo-table-wrap">
        {loading ? (
          <div className="neo-card-recess" data-testid="media-loading">
            Memuat daftar aset media...
          </div>
        ) : mediaList.length === 0 ? (
          <div className="neo-card-recess" data-testid="media-empty">
            Belum ada aset media yang tersimpan di bucket privat.
          </div>
        ) : (
          <table className="neo-table">
            <thead>
              <tr>
                <th>Pratinjau & Nama File</th>
                <th>Storage Path</th>
                <th>Tipe & Ukuran</th>
                <th>Status Signed URL</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {mediaList.map((m) => {
                const isExpired = expiredIds[m.id] || isSignedUrlExpired(m.signed_url_expires_at, 0);
                return (
                  <tr key={m.id} data-testid={`media-row-${m.id}`}>
                    <td style={{ fontWeight: 800 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        {m.signed_url && !isExpired ? (
                          <img
                            src={m.signed_url}
                            alt={m.file_name}
                            width={40}
                            height={40}
                            style={{ objectFit: 'cover', border: '2px solid #111111' }}
                            onError={() => setExpiredIds((prev) => ({ ...prev, [m.id]: true }))}
                          />
                        ) : (
                          <span className="neo-badge neo-badge-hazard">URL EXPIRED</span>
                        )}
                        <span>{m.file_name}</span>
                      </div>
                    </td>
                    <td>
                      <code style={{ fontSize: '0.76rem' }}>{m.storage_path}</code>
                    </td>
                    <td>
                      {m.mime_type} ({Math.round(m.size_bytes / 1024)} KB)
                    </td>
                    <td>
                      <span className={`neo-badge ${isExpired ? 'neo-badge-alert' : 'neo-badge-green'}`}>
                        {isExpired ? 'KEDALUWARSA' : 'AKTIF (SIGNED)'}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-testid={`btn-refresh-media-${m.id}`}
                          className="neo-btn"
                          onClick={() => void handleRefreshSignedUrl(m.id)}
                        >
                          <RefreshCw size={14} />
                          <span>Refresh URL</span>
                        </button>
                        <button
                          type="button"
                          className="neo-btn"
                          disabled={!m.signed_url || isExpired}
                          onClick={() => setFeedback(`Signed URL disalin: ${m.signed_url}`)}
                        >
                          <Copy size={14} />
                          <span>Salin Signed URL</span>
                        </button>
                        {canDeleteMedia ? (
                          <button
                            type="button"
                            data-testid={`btn-delete-media-${m.id}`}
                            className="neo-btn neo-btn-alert"
                            onClick={() => void handleDelete(m.id)}
                          >
                            <Trash2 size={14} />
                            <span>Hapus</span>
                          </button>
                        ) : (
                          <span className="neo-badge neo-badge-recess">HAPUS TERKUNCI</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
