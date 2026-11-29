import React, { useEffect, useState } from 'react';
import { Archive, CheckCircle, FileText, FolderPlus, Megaphone, Send, Trash2 } from 'lucide-react';
import { ArticleStatusBadge } from '../components/NeoComponents';
import { useAuth } from '../context/AuthContext';
import {
  CmsAnnouncementRecord,
  CmsArticleRecord,
  CmsCategoryRecord,
} from '../types/models';
import { ArticleStatus } from '../types/rbac';

export const ContentPage: React.FC = () => {
  const { actor, service, checkPermission, handleServiceError } = useAuth();
  const [articles, setArticles] = useState<CmsArticleRecord[]>([]);
  const [categories, setCategories] = useState<CmsCategoryRecord[]>([]);
  const [announcements, setAnnouncements] = useState<CmsAnnouncementRecord[]>([]);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [categoryId, setCategoryId] = useState('cat-nutrisi-harian');

  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'urgent'>('info');

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!actor) return;
    Promise.all([
      service.listArticles(actor),
      service.listCategories(actor),
      service.listAnnouncements(actor),
    ])
      .then(([arts, cats, anns]) => {
        setArticles(arts);
        setCategories(cats);
        setAnnouncements(anns);
      })
      .catch(handleServiceError);
  }, [actor, service, handleServiceError]);

  if (!actor) return null;

  const canPublish = checkPermission('articles:publish');
  const canArchive = checkPermission('articles:archive');
  const canDeleteArticle = checkPermission('articles:delete');
  const canWriteAnnouncements = checkPermission('announcements:write');

  const handleSaveArticle = async (targetStatus: ArticleStatus) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const saved = await service.upsertArticle(actor, {
        title,
        slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        category_id: categoryId,
        summary,
        content_markdown: markdown,
        status: targetStatus,
      });
      setArticles((prev) => [saved, ...prev.filter((a) => a.id !== saved.id)]);
      setStatusMessage(`Artikel "${saved.title}" disimpan dengan status: ${saved.status.toUpperCase()}.`);
      setTitle('');
      setSummary('');
      setMarkdown('');
    } catch (err) {
      if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        handleServiceError(err);
      }
    }
  };

  const handleTransitionExisting = async (article: CmsArticleRecord, nextStatus: ArticleStatus) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updated = await service.upsertArticle(actor, {
        id: article.id,
        title: article.title,
        slug: article.slug,
        category_id: article.category_id,
        summary: article.summary,
        content_markdown: article.content_markdown,
        status: nextStatus,
      });
      setArticles((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setStatusMessage(`Status artikel "${updated.title}" diperbarui menjadi ${updated.status.toUpperCase()}.`);
    } catch (err) {
      if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        handleServiceError(err);
      }
    }
  };

  const handleDeleteArticle = async (id: string) => {
    try {
      await service.deleteArticle(actor, id);
      setArticles((prev) => prev.filter((a) => a.id !== id));
      setStatusMessage('Artikel berhasil dihapus.');
    } catch (err) {
      if (err instanceof Error) setErrorMessage(err.message);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const saved = await service.upsertCategory(actor, {
        name: catName,
        slug: catSlug || catName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        description: catDesc,
      });
      setCategories((prev) => [saved, ...prev]);
      setCatName('');
      setCatSlug('');
      setCatDesc('');
      setStatusMessage(`Kategori "${saved.name}" berhasil ditambahkan.`);
    } catch (err) {
      if (err instanceof Error) setErrorMessage(err.message);
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const saved = await service.upsertAnnouncement(actor, {
        title: annTitle,
        body: annBody,
        severity: annSeverity,
        is_active: true,
      });
      setAnnouncements((prev) => [saved, ...prev]);
      setAnnTitle('');
      setAnnBody('');
      setStatusMessage(`Pengumuman "${saved.title}" berhasil diterbitkan.`);
    } catch (err) {
      if (err instanceof Error) setErrorMessage(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div className="neo-card">
        <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>
          Manajemen Konten Edukasi, Kategori & Pengumuman
        </h2>
        <p style={{ margin: '0.25rem 0 0', fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
          Alur editorial: <code>draft</code> &rarr; <code>in_review</code> &rarr; <code>published</code> &rarr;{' '}
          <code>archived</code>. Content Editor tanpa izin <code>articles:publish</code> hanya dapat menyimpan draft atau mengirim review.
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          data-testid="content-status-banner"
          className="neo-card"
          style={{ background: 'var(--neo-lime)', fontWeight: 800 }}
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="content-error-banner"
          className="neo-card"
          style={{ background: 'var(--neo-alert)', color: '#FFFFFF', fontWeight: 800 }}
        >
          {errorMessage}
        </div>
      )}

      <div className="neo-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
          <FileText size={18} />
          <h3 style={{ margin: 0, fontWeight: 900 }}>Editor Artikel Edukasi Baru</h3>
        </div>

        <div className="neo-grid-2" style={{ marginBottom: '0.8rem' }}>
          <div>
            <label htmlFor="art-title" className="neo-label">
              Judul Artikel
            </label>
            <input
              id="art-title"
              data-testid="input-article-title"
              type="text"
              className="neo-input"
              placeholder="Judul artikel edukasi gizi..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="art-cat" className="neo-label">
              Kategori Artikel
            </label>
            <select
              id="art-cat"
              data-testid="select-article-category"
              className="neo-select"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ marginBottom: '0.8rem' }}>
          <label htmlFor="art-summary" className="neo-label">
            Ringkasan Singkat
          </label>
          <input
            id="art-summary"
            data-testid="input-article-summary"
            type="text"
            className="neo-input"
            placeholder="Ringkasan 1-2 kalimat..."
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
        </div>

        <div style={{ marginBottom: '1rem' }}>
          <label htmlFor="art-markdown" className="neo-label">
            Konten Markdown
          </label>
          <textarea
            id="art-markdown"
            data-testid="input-article-markdown"
            rows={4}
            className="neo-textarea"
            placeholder="Tulis isi artikel dalam format Markdown..."
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            data-testid="btn-save-draft"
            className="neo-btn"
            onClick={() => void handleSaveArticle('draft')}
          >
            Simpan sebagai Draft
          </button>

          <button
            type="button"
            data-testid="btn-submit-review"
            className="neo-btn neo-btn-hazard"
            onClick={() => void handleSaveArticle('in_review')}
          >
            <Send size={15} />
            <span>Kirim untuk Review (In Review)</span>
          </button>

          <button
            type="button"
            data-testid="btn-publish-article"
            disabled={!canPublish}
            className="neo-btn neo-btn-green"
            onClick={() => void handleSaveArticle('published')}
          >
            <CheckCircle size={15} />
            <span>{canPublish ? 'Publikasikan Sekarang' : 'Publish Terkunci (Butuh Izin)'}</span>
          </button>
        </div>
      </div>

      <div className="neo-table-wrap">
        <table className="neo-table">
          <thead>
            <tr>
              <th>Judul Artikel</th>
              <th>Kategori</th>
              <th>Penulis</th>
              <th>Status</th>
              <th>Tindakan Workflow</th>
            </tr>
          </thead>
          <tbody>
            {articles.map((art) => (
              <tr key={art.id} data-testid={`article-row-${art.id}`}>
                <td>
                  <div style={{ fontWeight: 800 }}>{art.title}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--neo-ink-secondary)' }}>
                    {art.summary}
                  </div>
                </td>
                <td>{art.category_name}</td>
                <td>{art.author_name}</td>
                <td>
                  <ArticleStatusBadge status={art.status} />
                </td>
                <td>
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    {art.status !== 'in_review' && (
                      <button
                        type="button"
                        data-testid={`btn-to-review-${art.id}`}
                        className="neo-btn neo-btn-hazard"
                        onClick={() => void handleTransitionExisting(art, 'in_review')}
                      >
                        Ke Review
                      </button>
                    )}

                    {canPublish && art.status !== 'published' && (
                      <button
                        type="button"
                        data-testid={`btn-to-publish-${art.id}`}
                        className="neo-btn neo-btn-green"
                        onClick={() => void handleTransitionExisting(art, 'published')}
                      >
                        Publish
                      </button>
                    )}

                    {canArchive && art.status !== 'archived' && (
                      <button
                        type="button"
                        data-testid={`btn-to-archive-${art.id}`}
                        className="neo-btn neo-btn-cobalt"
                        onClick={() => void handleTransitionExisting(art, 'archived')}
                      >
                        <Archive size={14} />
                        <span>Arsipkan</span>
                      </button>
                    )}

                    {canDeleteArticle && (
                      <button
                        type="button"
                        data-testid={`btn-delete-article-${art.id}`}
                        className="neo-btn neo-btn-alert"
                        onClick={() => void handleDeleteArticle(art.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="neo-grid-2">
        <form className="neo-card" onSubmit={(e) => void handleSaveCategory(e)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <FolderPlus size={18} />
            <h3 style={{ margin: 0, fontWeight: 900 }}>Kategori Artikel ({categories.length})</h3>
          </div>
          <div style={{ marginBottom: '0.65rem' }}>
            <label htmlFor="cat-name" className="neo-label">
              Nama Kategori
            </label>
            <input
              id="cat-name"
              data-testid="input-category-name"
              type="text"
              required
              className="neo-input"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
            />
          </div>
          <div style={{ marginBottom: '0.65rem' }}>
            <label htmlFor="cat-desc" className="neo-label">
              Deskripsi
            </label>
            <input
              id="cat-desc"
              data-testid="input-category-desc"
              type="text"
              required
              className="neo-input"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
            />
          </div>
          <button type="submit" data-testid="btn-save-category" className="neo-btn neo-btn-lime">
            Tambah Kategori
          </button>
        </form>

        {canWriteAnnouncements ? (
          <form className="neo-card" onSubmit={(e) => void handleSaveAnnouncement(e)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <Megaphone size={18} />
              <h3 style={{ margin: 0, fontWeight: 900 }}>
                Pengumuman Aplikasi ({announcements.length})
              </h3>
            </div>
            <div style={{ marginBottom: '0.65rem' }}>
              <label htmlFor="ann-title" className="neo-label">
                Judul Pengumuman
              </label>
              <input
                id="ann-title"
                data-testid="input-announcement-title"
                type="text"
                required
                className="neo-input"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
              />
            </div>
            <div style={{ marginBottom: '0.65rem' }}>
              <label htmlFor="ann-body" className="neo-label">
                Isi Pesan
              </label>
              <input
                id="ann-body"
                data-testid="input-announcement-body"
                type="text"
                required
                className="neo-input"
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
              />
            </div>
            <div style={{ marginBottom: '0.75rem' }}>
              <label htmlFor="ann-sev" className="neo-label">
                Tingkat Prioritas
              </label>
              <select
                id="ann-sev"
                className="neo-select"
                value={annSeverity}
                onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'warning' | 'urgent')}
              >
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <button type="submit" data-testid="btn-save-announcement" className="neo-btn neo-btn-hazard">
              Terbitkan Pengumuman
            </button>
          </form>
        ) : (
          <div className="neo-card-recess" data-testid="announcements-locked-notice">
            <h3 style={{ marginTop: 0, fontWeight: 900 }}>Manajemen Pengumuman Terkunci</h3>
            <p style={{ fontSize: '0.85rem', margin: 0 }}>
              Hanya Admin dan Super Admin yang memiliki izin <code>announcements:write</code> untuk menerbitkan banner pengumuman global ke aplikasi konsumen.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
