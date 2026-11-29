import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Eye,
  Megaphone,
  PenLine,
  Plus,
  RotateCcw,
  Send,
  Tag,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatWibDateTime, isSafeHttpsUrl } from '../core/security';
import { ArticleStatusBadge } from '../components/NeoComponents';
import {
  ConfirmDialog,
  EmptyState,
  FieldHelp,
  InlineAlert,
  PageHeader,
  SkeletonBlock,
} from '../components/NeoPrimitives';
import {
  CmsAnnouncementRecord,
  CmsArticleRecord,
  CmsCategoryRecord,
  CmsMediaRecord,
} from '../types/models';
import { ArticleStatus } from '../types/rbac';

type ContentTab = 'articles' | 'categories' | 'announcements';

const MARKDOWN_PATTERN = /(^#{1,6}\s|\*\*[^*]+\*\*|__[^_]+__|```|\[[^\]]+\]\([^)]+\))/m;

export const ContentPage: React.FC = () => {
  const {
    actor,
    service,
    handleServiceError,
    checkPermission,
    showToast,
    setIsDirty,
    moduleFilter,
    clearModuleFilter,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<ContentTab>('articles');
  const [articles, setArticles] = useState<CmsArticleRecord[]>([]);
  const [categories, setCategories] = useState<CmsCategoryRecord[]>([]);
  const [announcements, setAnnouncements] = useState<CmsAnnouncementRecord[]>([]);
  const [publicMedia, setPublicMedia] = useState<CmsMediaRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Article editor state
  const [editingArticleId, setEditingArticleId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [summary, setSummary] = useState('');
  const [contentMarkdown, setContentMarkdown] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [articleSearch, setArticleSearch] = useState('');
  const [articleStatusFilter, setArticleStatusFilter] = useState<string>('all');
  const [savingArticle, setSavingArticle] = useState(false);

  // Category form state
  const [editingCatId, setEditingCatId] = useState<string | undefined>(undefined);
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Announcement form state
  const [editingAnnId, setEditingAnnId] = useState<string | undefined>(undefined);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'urgent'>('info');
  const [annActive, setAnnActive] = useState(true);

  // Confirm dialogs
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
    run: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  useEffect(() => {
    if (moduleFilter === 'announcements') {
      setActiveTab('announcements');
      clearModuleFilter();
    } else if (
      moduleFilter === 'in_review' ||
      moduleFilter === 'published' ||
      moduleFilter === 'draft' ||
      moduleFilter === 'archived'
    ) {
      setActiveTab('articles');
      setArticleStatusFilter(moduleFilter);
      clearModuleFilter();
    }
  }, [moduleFilter, clearModuleFilter]);

  useEffect(() => {
    return () => setIsDirty(false);
  }, [setIsDirty]);

  const loadData = useCallback(async () => {
    if (!actor) return;
    setLoading(true);
    try {
      const [artList, catList, annList, mediaList] = await Promise.all([
        service.listArticles(actor),
        service.listCategories(actor),
        service.listAnnouncements(actor),
        service.listMedia(actor).catch(() => [] as CmsMediaRecord[]),
      ]);
      setArticles(artList);
      setCategories(catList);
      setAnnouncements(annList);
      setPublicMedia(mediaList.filter((m) => Boolean(m.public_url)));
      setCategoryId((prev) => prev || catList[0]?.id || '');
    } catch (err) {
      handleServiceError(err);
    } finally {
      setLoading(false);
    }
  }, [actor, service, handleServiceError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const hasRawMarkdown = useMemo(() => MARKDOWN_PATTERN.test(contentMarkdown), [contentMarkdown]);

  const filteredArticles = useMemo(() => {
    const q = articleSearch.trim().toLowerCase();
    return articles.filter((a) => {
      if (articleStatusFilter !== 'all' && a.status !== articleStatusFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.category_name.toLowerCase().includes(q)
      );
    });
  }, [articles, articleSearch, articleStatusFilter]);

  if (!actor) return null;

  const canPublish = checkPermission('articles:publish');
  const canDelete = checkPermission('articles:delete');
  const canWriteAnn = checkPermission('announcements:write');

  const resetArticleForm = () => {
    setEditingArticleId(undefined);
    setTitle('');
    setSlug('');
    setSummary('');
    setContentMarkdown('');
    setCoverImageUrl('');
    setIsDirty(false);
  };

  const startEditArticle = (art: CmsArticleRecord) => {
    setEditingArticleId(art.id);
    setTitle(art.title);
    setSlug(art.slug);
    setCategoryId(art.category_id || categories[0]?.id || '');
    setSummary(art.summary);
    setContentMarkdown(art.content_markdown);
    setCoverImageUrl(art.cover_image_url ?? '');
    setIsDirty(false);
  };

  const saveArticle = async (status: ArticleStatus) => {
    if (!title.trim() || !contentMarkdown.trim()) {
      showToast('error', 'Judul dan isi artikel wajib diisi.');
      return;
    }
    if (coverImageUrl.trim() && !isSafeHttpsUrl(coverImageUrl.trim())) {
      showToast('error', 'URL gambar sampul harus berupa tautan HTTPS yang valid.');
      return;
    }

    const doSave = async () => {
      setSavingArticle(true);
      try {
        await service.upsertArticle(actor, {
          id: editingArticleId,
          title: title.trim(),
          slug:
            slug.trim() ||
            title
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/(^-|-$)/g, ''),
          category_id: categoryId,
          summary: summary.trim(),
          content_markdown: contentMarkdown,
          cover_image_url: coverImageUrl.trim() || undefined,
          status,
        });
        showToast('success', `Artikel "${title.trim()}" disimpan dengan status ${status}.`);
        resetArticleForm();
        await loadData();
      } catch (err) {
        handleServiceError(err);
      } finally {
        setSavingArticle(false);
      }
    };

    if (status === 'published') {
      setConfirmAction({
        title: 'Terbitkan Artikel ke Aplikasi Mobile',
        message: `Artikel "${title.trim()}" akan langsung tampil untuk seluruh pengguna aplikasi mobile OopsieEats. Lanjutkan?`,
        confirmLabel: 'Ya, Terbitkan',
        tone: 'primary',
        run: doSave,
      });
      return;
    }
    await doSave();
  };

  const requestStatusChange = (art: CmsArticleRecord, nextStatus: ArticleStatus) => {
    const run = async () => {
      await service.transitionArticleStatus(actor, art.id, nextStatus);
      showToast('success', `Status artikel "${art.title}" diubah menjadi ${nextStatus}.`);
      await loadData();
    };
    if (nextStatus === 'published' || nextStatus === 'archived') {
      setConfirmAction({
        title: nextStatus === 'published' ? 'Terbitkan Artikel' : 'Arsipkan Artikel',
        message:
          nextStatus === 'published'
            ? `Terbitkan "${art.title}" agar dapat dibaca pengguna aplikasi mobile?`
            : `Arsipkan "${art.title}" agar disembunyikan dari aplikasi mobile?`,
        confirmLabel: nextStatus === 'published' ? 'Terbitkan' : 'Arsipkan',
        tone: nextStatus === 'archived' ? 'warning' : 'primary',
        run,
      });
      return;
    }
    void run().catch((err) => handleServiceError(err));
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await service.upsertCategory(actor, {
        id: editingCatId,
        name: catName.trim(),
        slug:
          catSlug.trim() ||
          catName
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-'),
        description: catDesc.trim(),
      });
      showToast('success', `Kategori "${catName.trim()}" disimpan.`);
      setEditingCatId(undefined);
      setCatName('');
      setCatSlug('');
      setCatDesc('');
      await loadData();
    } catch (err) {
      handleServiceError(err);
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await service.upsertAnnouncement(actor, {
        id: editingAnnId,
        title: annTitle.trim(),
        body: annBody.trim(),
        severity: annSeverity,
        is_active: annActive,
      });
      showToast('success', `Pengumuman "${annTitle.trim()}" disimpan.`);
      setEditingAnnId(undefined);
      setAnnTitle('');
      setAnnBody('');
      setAnnSeverity('info');
      setAnnActive(true);
      await loadData();
    } catch (err) {
      handleServiceError(err);
    }
  };

  const qualityChecks = [
    { label: 'Judul jelas (minimal 10 karakter)', ok: title.trim().length >= 10 },
    { label: 'Ringkasan untuk pencarian aplikasi terisi', ok: summary.trim().length >= 20 },
    { label: 'Isi artikel memadai (minimal 80 karakter)', ok: contentMarkdown.trim().length >= 80 },
    { label: 'Bebas simbol Markdown mentah (aman untuk mobile)', ok: !hasRawMarkdown },
    {
      label: 'Gambar sampul HTTPS valid (opsional)',
      ok: !coverImageUrl.trim() || isSafeHttpsUrl(coverImageUrl.trim()),
    },
  ];

  return (
    <div className="neo-stack">
      <PageHeader
        title="Konten & Artikel"
        subtitle="Kelola artikel edukasi gizi, kategori bacaan, dan pengumuman untuk aplikasi mobile OopsieEats."
      />

      {/* 3-Tab Editorial Navigation */}
      <div className="neo-tabs" role="tablist" aria-label="Modul Konten">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'articles'}
          className={`neo-tab ${activeTab === 'articles' ? 'active' : ''}`}
          onClick={() => setActiveTab('articles')}
        >
          <PenLine size={15} aria-hidden="true" />
          <span>Artikel Edukasi ({articles.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'categories'}
          className={`neo-tab ${activeTab === 'categories' ? 'active' : ''}`}
          onClick={() => setActiveTab('categories')}
        >
          <Tag size={15} aria-hidden="true" />
          <span>Kategori ({categories.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'announcements'}
          className={`neo-tab ${activeTab === 'announcements' ? 'active' : ''}`}
          onClick={() => setActiveTab('announcements')}
        >
          <Megaphone size={15} aria-hidden="true" />
          <span>Pengumuman Aplikasi ({announcements.length})</span>
        </button>
      </div>

      {/* TAB 1: ARTIKEL EDUKASI */}
      {activeTab === 'articles' && (
        <div className="neo-stack">
          <div className="neo-grid-asymmetric">
            {/* Article Editor */}
            <section className="neo-card neo-stack" aria-label="Editor Artikel Edukasi">
              <div className="neo-row-between">
                <h2 className="neo-section-title" style={{ margin: 0 }}>
                  {editingArticleId ? 'Edit Artikel' : 'Tulis Artikel Baru'}
                </h2>
                {editingArticleId && (
                  <button type="button" className="neo-btn neo-btn-sm" onClick={resetArticleForm}>
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>Batal Edit</span>
                  </button>
                )}
              </div>

              <div className="neo-grid-2">
                <div className="neo-field">
                  <label className="neo-label" htmlFor="article-title">
                    Judul Artikel
                  </label>
                  <input
                    id="article-title"
                    data-testid="input-article-title"
                    className="neo-input"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Contoh: Panduan Porsi Protein Harian"
                  />
                </div>

                <div className="neo-field">
                  <label className="neo-label" htmlFor="article-category">
                    Kategori
                  </label>
                  <select
                    id="article-category"
                    data-testid="select-article-category"
                    className="neo-select"
                    value={categoryId}
                    onChange={(e) => {
                      setCategoryId(e.target.value);
                      setIsDirty(true);
                    }}
                  >
                    <option value="">— Pilih Kategori —</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="neo-grid-2">
                <div className="neo-field">
                  <label className="neo-label" htmlFor="article-cover">
                    URL Gambar Sampul (HTTPS Publik)
                  </label>
                  <input
                    id="article-cover"
                    className="neo-input"
                    value={coverImageUrl}
                    onChange={(e) => {
                      setCoverImageUrl(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="https://..."
                  />
                  <FieldHelp>
                    Gunakan gambar dari bucket Sampul Publik agar URL permanen tidak kedaluwarsa di aplikasi mobile.
                  </FieldHelp>
                </div>

                {publicMedia.length > 0 && (
                  <div className="neo-field">
                    <label className="neo-label" htmlFor="article-cover-picker">
                      Pilih dari Pustaka Media Publik
                    </label>
                    <select
                      id="article-cover-picker"
                      className="neo-select"
                      value={coverImageUrl}
                      onChange={(e) => {
                        setCoverImageUrl(e.target.value);
                        setIsDirty(true);
                      }}
                    >
                      <option value="">— Pilih gambar sampul —</option>
                      {publicMedia.map((m) => (
                        <option key={m.id} value={m.public_url ?? ''}>
                          {m.file_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="neo-field">
                <label className="neo-label" htmlFor="article-summary">
                  Ringkasan Singkat (Dipakai Pencarian Mobile)
                </label>
                <input
                  id="article-summary"
                  data-testid="input-article-summary"
                  className="neo-input"
                  value={summary}
                  onChange={(e) => {
                    setSummary(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Ringkasan 1–2 kalimat yang muncul di daftar artikel mobile"
                />
              </div>

              <div className="neo-field">
                <label className="neo-label" htmlFor="article-body">
                  Isi Artikel
                </label>
                <textarea
                  id="article-body"
                  data-testid="input-article-markdown"
                  className="neo-textarea"
                  rows={8}
                  value={contentMarkdown}
                  onChange={(e) => {
                    setContentMarkdown(e.target.value);
                    setIsDirty(true);
                  }}
                  placeholder="Tulis isi artikel dalam paragraf yang rapi tanpa simbol Markdown mentah..."
                />
              </div>

              {hasRawMarkdown && (
                <InlineAlert tone="warning" title="Simbol Markdown terdeteksi">
                  Aplikasi mobile saat ini menampilkan isi artikel sebagai teks polos (<code>SelectableText</code>).
                  Simbol seperti <code>##</code> atau <code>**tebal**</code> akan tampil apa adanya di layar pengguna.
                </InlineAlert>
              )}

              <div className="neo-row">
                <button
                  type="button"
                  data-testid="btn-save-draft"
                  className="neo-btn"
                  disabled={savingArticle}
                  onClick={() => void saveArticle('draft')}
                >
                  Simpan Draf
                </button>
                <button
                  type="button"
                  data-testid="btn-submit-review"
                  className="neo-btn neo-btn-hazard"
                  disabled={savingArticle}
                  onClick={() => void saveArticle('in_review')}
                >
                  <Send size={15} aria-hidden="true" />
                  <span>Ajukan Review</span>
                </button>
                <button
                  type="button"
                  data-testid="btn-publish-article"
                  className="neo-btn neo-btn-lime"
                  disabled={!canPublish || savingArticle}
                  title={
                    canPublish
                      ? 'Terbitkan artikel langsung ke aplikasi mobile'
                      : 'Memerlukan izin articles:publish dari Super Admin'
                  }
                  onClick={() => void saveArticle('published')}
                >
                  Terbitkan Sekarang
                </button>
              </div>
            </section>

            {/* Mobile Preview & Quality Checklist */}
            <aside className="neo-stack">
              <section className="neo-card neo-stack-sm" aria-label="Pratinjau Tampilan Mobile">
                <div className="neo-row">
                  <Eye size={16} aria-hidden="true" />
                  <h3 className="neo-section-title" style={{ margin: 0 }}>
                    Pratinjau Tampilan Mobile
                  </h3>
                </div>
                <div className="neo-card-recess neo-stack-sm" style={{ background: 'var(--neo-canvas)' }}>
                  {coverImageUrl.trim() && isSafeHttpsUrl(coverImageUrl.trim()) && (
                    <img
                      src={coverImageUrl.trim()}
                      alt="Pratinjau sampul artikel"
                      style={{
                        width: '100%',
                        height: 130,
                        objectFit: 'cover',
                        borderRadius: 4,
                        border: 'var(--neo-border-thin)',
                      }}
                    />
                  )}
                  <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                    {title.trim() || 'Judul Artikel Anda'}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--neo-ink-secondary)' }}>
                    {summary.trim() || 'Ringkasan artikel akan tampil di sini.'}
                  </div>
                  <div
                    style={{
                      fontSize: '0.84rem',
                      whiteSpace: 'pre-wrap',
                      borderTop: 'var(--neo-border-thin)',
                      paddingTop: 8,
                      maxHeight: 160,
                      overflowY: 'auto',
                    }}
                  >
                    {contentMarkdown.trim() || 'Isi artikel (teks polos seperti di Flutter SelectableText)...'}
                  </div>
                </div>
              </section>

              <section className="neo-card neo-stack-sm" aria-label="Daftar Periksa Kualitas">
                <h3 className="neo-section-title" style={{ margin: 0 }}>
                  Daftar Periksa Kualitas
                </h3>
                {qualityChecks.map((item) => (
                  <div key={item.label} className="neo-row" style={{ fontSize: '0.84rem' }}>
                    <CheckCircle2
                      size={16}
                      aria-hidden="true"
                      style={{
                        color: item.ok ? 'var(--neo-green)' : 'var(--neo-ink-muted)',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ color: item.ok ? 'var(--neo-ink)' : 'var(--neo-ink-secondary)' }}>
                      {item.label}
                    </span>
                  </div>
                ))}
              </section>
            </aside>
          </div>

          {/* Articles Table */}
          <section className="neo-card neo-stack" aria-label="Daftar Artikel">
            <div className="neo-filter-bar">
              <input
                type="search"
                aria-label="Cari artikel"
                className="neo-input"
                style={{ flex: '1 1 220px' }}
                placeholder="Cari judul, ringkasan, atau kategori..."
                value={articleSearch}
                onChange={(e) => setArticleSearch(e.target.value)}
              />
              <select
                aria-label="Filter status artikel"
                className="neo-select"
                style={{ width: 'auto', minWidth: 180 }}
                value={articleStatusFilter}
                onChange={(e) => setArticleStatusFilter(e.target.value)}
              >
                <option value="all">Semua Status ({articles.length})</option>
                <option value="draft">Draf</option>
                <option value="in_review">Menunggu Review</option>
                <option value="published">Terbit</option>
                <option value="archived">Diarsipkan</option>
              </select>
            </div>

            {loading ? (
              <SkeletonBlock height={120} />
            ) : filteredArticles.length === 0 ? (
              <EmptyState
                title="Belum ada artikel yang cocok"
                description="Tulis artikel pertama Anda di formulir atas atau reset filter status."
              />
            ) : (
              <div className="neo-table-wrap">
                <table className="neo-table">
                  <thead>
                    <tr>
                      <th>Artikel</th>
                      <th>Kategori</th>
                      <th>Status</th>
                      <th>Diperbarui</th>
                      <th>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredArticles.map((art) => (
                      <tr key={art.id} data-testid={`article-row-${art.id}`}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{art.title}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--neo-ink-secondary)' }}>
                            Oleh {art.author_name}
                          </div>
                        </td>
                        <td>{art.category_name}</td>
                        <td>
                          <ArticleStatusBadge status={art.status} />
                        </td>
                        <td style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                          {formatWibDateTime(art.updated_at)}
                        </td>
                        <td>
                          <div className="neo-row">
                            <button
                              type="button"
                              className="neo-btn neo-btn-sm"
                              onClick={() => startEditArticle(art)}
                            >
                              Edit
                            </button>
                            {art.status === 'draft' && (
                              <button
                                type="button"
                                data-testid={`btn-to-review-${art.id}`}
                                className="neo-btn neo-btn-sm neo-btn-hazard"
                                onClick={() => requestStatusChange(art, 'in_review')}
                              >
                                Ajukan Review
                              </button>
                            )}
                            {art.status === 'in_review' && (
                              <button
                                type="button"
                                className="neo-btn neo-btn-sm"
                                onClick={() => requestStatusChange(art, 'draft')}
                              >
                                Kembalikan ke Draf
                              </button>
                            )}
                            {canPublish && art.status !== 'published' && (
                              <button
                                type="button"
                                data-testid={`btn-to-publish-${art.id}`}
                                className="neo-btn neo-btn-sm neo-btn-lime"
                                onClick={() => requestStatusChange(art, 'published')}
                              >
                                Terbitkan
                              </button>
                            )}
                            {canPublish && art.status === 'published' && (
                              <button
                                type="button"
                                data-testid={`btn-to-archive-${art.id}`}
                                className="neo-btn neo-btn-sm"
                                onClick={() => requestStatusChange(art, 'archived')}
                              >
                                <Archive size={14} aria-hidden="true" />
                                <span>Arsipkan</span>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                data-testid={`btn-delete-article-${art.id}`}
                                className="neo-btn neo-btn-sm neo-btn-alert"
                                onClick={() =>
                                  setConfirmAction({
                                    title: 'Hapus Artikel Permanen',
                                    message: `Hapus artikel "${art.title}" secara permanen?`,
                                    confirmLabel: 'Hapus',
                                    tone: 'danger',
                                    run: async () => {
                                      await service.deleteArticle(actor, art.id);
                                      showToast('success', `Artikel "${art.title}" dihapus.`);
                                      await loadData();
                                    },
                                  })
                                }
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: KATEGORI */}
      {activeTab === 'categories' && (
        <div className="neo-grid-2">
          <section className="neo-card">
            <h2 className="neo-section-title">
              {editingCatId ? 'Edit Kategori' : 'Tambah Kategori Baru'}
            </h2>
            <form className="neo-stack" onSubmit={(e) => void handleSaveCategory(e)}>
              <div className="neo-field">
                <label className="neo-label" htmlFor="cat-name">
                  Nama Kategori
                </label>
                <input
                  id="cat-name"
                  data-testid="input-category-name"
                  className="neo-input"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Contoh: Nutrisi Harian"
                  required
                />
              </div>
              <div className="neo-field">
                <label className="neo-label" htmlFor="cat-slug">
                  Slug (Opsional)
                </label>
                <input
                  id="cat-slug"
                  className="neo-input neo-mono"
                  value={catSlug}
                  onChange={(e) => setCatSlug(e.target.value)}
                  placeholder="nutrisi-harian"
                />
              </div>
              <div className="neo-field">
                <label className="neo-label" htmlFor="cat-desc">
                  Deskripsi Singkat
                </label>
                <textarea
                  id="cat-desc"
                  data-testid="input-category-desc"
                  className="neo-textarea"
                  rows={3}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                />
              </div>
              <div className="neo-row">
                {editingCatId && (
                  <button
                    type="button"
                    className="neo-btn"
                    onClick={() => {
                      setEditingCatId(undefined);
                      setCatName('');
                      setCatSlug('');
                      setCatDesc('');
                    }}
                  >
                    Batal
                  </button>
                )}
                <button type="submit" data-testid="btn-save-category" className="neo-btn neo-btn-lime">
                  <Plus size={15} aria-hidden="true" />
                  <span>Simpan Kategori</span>
                </button>
              </div>
            </form>
          </section>

          <section className="neo-card">
            <h2 className="neo-section-title">Daftar Kategori</h2>
            <div className="neo-table-wrap">
              <table className="neo-table">
                <thead>
                  <tr>
                    <th>Kategori</th>
                    <th>Artikel</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{cat.name}</div>
                        <div className="neo-mono" style={{ fontSize: '0.76rem', color: 'var(--neo-ink-muted)' }}>
                          {cat.slug}
                        </div>
                      </td>
                      <td className="tabular-nums">{cat.article_count}</td>
                      <td>
                        <div className="neo-row">
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setCatName(cat.name);
                              setCatSlug(cat.slug);
                              setCatDesc(cat.description);
                            }}
                          >
                            Edit
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              className="neo-btn neo-btn-sm neo-btn-alert"
                              onClick={() =>
                                setConfirmAction({
                                  title: 'Hapus Kategori',
                                  message: `Hapus kategori "${cat.name}"?`,
                                  confirmLabel: 'Hapus',
                                  tone: 'danger',
                                  run: async () => {
                                    await service.deleteCategory(actor, cat.id);
                                    showToast('success', `Kategori "${cat.name}" dihapus.`);
                                    await loadData();
                                  },
                                })
                              }
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: PENGUMUMAN APLIKASI */}
      {activeTab === 'announcements' && (
        <div className="neo-stack">
          <InlineAlert tone="info" title="Cara kerja Pengumuman di aplikasi mobile">
            Aplikasi mobile OopsieEats saat ini hanya menampilkan 1 pengumuman aktif paling atas di beranda.
            Nonaktifkan pengumuman lama agar pengumuman terbaru tampil.
          </InlineAlert>

          <div className="neo-grid-2">
            <section className="neo-card">
              <h2 className="neo-section-title">
                {editingAnnId ? 'Edit Pengumuman' : 'Buat Pengumuman Baru'}
              </h2>
              {canWriteAnn ? (
                <form className="neo-stack" onSubmit={(e) => void handleSaveAnnouncement(e)}>
                  <div className="neo-field">
                    <label className="neo-label" htmlFor="ann-title">
                      Judul Pengumuman
                    </label>
                    <input
                      id="ann-title"
                      data-testid="input-announcement-title"
                      className="neo-input"
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      required
                    />
                  </div>
                  <div className="neo-field">
                    <label className="neo-label" htmlFor="ann-body">
                      Isi Pesan
                    </label>
                    <textarea
                      id="ann-body"
                      data-testid="input-announcement-body"
                      className="neo-textarea"
                      rows={3}
                      value={annBody}
                      onChange={(e) => setAnnBody(e.target.value)}
                      required
                    />
                  </div>
                  <div className="neo-field">
                    <label className="neo-label" htmlFor="ann-severity">
                      Tingkat Prioritas
                    </label>
                    <select
                      id="ann-severity"
                      className="neo-select"
                      value={annSeverity}
                      onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'warning' | 'urgent')}
                    >
                      <option value="info">Informasi</option>
                      <option value="warning">Peringatan</option>
                      <option value="urgent">Penting / Mendesak</option>
                    </select>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={annActive}
                      onChange={(e) => setAnnActive(e.target.checked)}
                    />
                    <span>Aktifkan segera di aplikasi mobile</span>
                  </label>
                  <button type="submit" data-testid="btn-save-announcement" className="neo-btn neo-btn-hazard">
                    Simpan Pengumuman
                  </button>
                </form>
              ) : (
                <div className="neo-card-recess" data-testid="announcements-locked-notice">
                  Pengumuman aplikasi hanya dapat dibuat atau diubah oleh Admin atau Super Admin.
                </div>
              )}
            </section>

            <section className="neo-card">
              <h2 className="neo-section-title">Daftar Pengumuman</h2>
              {announcements.length === 0 ? (
                <EmptyState
                  title="Belum ada pengumuman"
                  description="Buat pengumuman informasi atau peringatan untuk pengguna aplikasi mobile."
                />
              ) : (
                <div className="neo-stack-sm">
                  {announcements.map((ann) => (
                    <div key={ann.id} className="neo-card-recess neo-stack-sm">
                      <div className="neo-row-between">
                        <strong>{ann.title}</strong>
                        <span className={`neo-badge ${ann.is_active ? 'neo-badge-green' : 'neo-badge-recess'}`}>
                          {ann.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--neo-ink-secondary)' }}>
                        {ann.body}
                      </p>
                      {canWriteAnn && (
                        <div className="neo-row">
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm"
                            onClick={() => {
                              setEditingAnnId(ann.id);
                              setAnnTitle(ann.title);
                              setAnnBody(ann.body);
                              setAnnSeverity(ann.severity);
                              setAnnActive(ann.is_active);
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm neo-btn-hazard"
                            onClick={() =>
                              void service
                                .toggleAnnouncementActive(actor, ann.id, !ann.is_active)
                                .then(() => {
                                  showToast('success', 'Status pengumuman diperbarui.');
                                  return loadData();
                                })
                                .catch((err) => handleServiceError(err))
                            }
                          >
                            {ann.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm neo-btn-alert"
                            onClick={() =>
                              setConfirmAction({
                                title: 'Hapus Pengumuman',
                                message: `Hapus pengumuman "${ann.title}"?`,
                                confirmLabel: 'Hapus',
                                tone: 'danger',
                                run: async () => {
                                  await service.deleteAnnouncement(actor, ann.id);
                                  showToast('success', 'Pengumuman dihapus.');
                                  await loadData();
                                },
                              })
                            }
                          >
                            Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Shared Confirm Dialog */}
      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction?.title ?? ''}
        message={confirmAction?.message ?? ''}
        confirmLabel={confirmAction?.confirmLabel ?? 'Konfirmasi'}
        tone={confirmAction?.tone ?? 'primary'}
        loading={confirmLoading}
        onConfirm={async () => {
          if (!confirmAction) return;
          setConfirmLoading(true);
          try {
            await confirmAction.run();
            setConfirmAction(null);
          } catch (err) {
            handleServiceError(err);
          } finally {
            setConfirmLoading(false);
          }
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
