import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Eye,
  Image as ImageIcon,
  Megaphone,
  Monitor,
  PenLine,
  Plus,
  RotateCcw,
  Save,
  Send,
  Smartphone,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CmsAuthError } from '../services/cmsRepository';
import { formatWibDateTime, isSafeHttpsUrl } from '../core/security';
import { ArticleStatusBadge, PaginationBar, useIsMobileViewport } from '../components/NeoComponents';
import {
  ConfirmDialog,
  EmptyState,
  FieldHelp,
  InlineAlert,
  PageHeader,
  SkeletonBlock,
} from '../components/NeoPrimitives';
import { ReferenceManager } from '../components/editorial/ReferenceManager';
import { ArticleRenderer } from '../components/editorial/ArticleRenderer';

const TipTapEditor = React.lazy(() =>
  import('../components/editorial/TipTapEditor').then((m) => ({
    default: m.TipTapEditor,
  })),
);
import {
  ArticleReference,
  ArticleSeoMetadata,
  CitationStyle,
  DEFAULT_ARTICLE_SEO,
  EditorialDocumentPayload,
} from '../types/editorial';
import {
  CmsAnnouncementRecord,
  CmsArticleRecord,
  CmsCategoryRecord,
  CmsMediaRecord,
} from '../types/models';
import { ArticleStatus } from '../types/rbac';
import { renumberInlineCitationsInHtml } from '../utils/citationFormatter';
import {
  buildContentMarkdownForSave,
  htmlToReadableMarkdown,
  parseArticleToEditorial,
} from '../utils/editorialCodec';

type ContentTab = 'articles' | 'categories' | 'announcements';
type SidebarTab = 'content' | 'seo' | 'publishing';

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
  const isMobile = useIsMobileViewport();

  const [activeTab, setActiveTab] = useState<ContentTab>('articles');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('content');
  const [articles, setArticles] = useState<CmsArticleRecord[]>([]);
  const [categories, setCategories] = useState<CmsCategoryRecord[]>([]);
  const [announcements, setAnnouncements] = useState<CmsAnnouncementRecord[]>([]);
  const [publicMedia, setPublicMedia] = useState<CmsMediaRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Editorial Studio State
  const [editingArticleId, setEditingArticleId] = useState<string | undefined>(undefined);
  const [editingStatus, setEditingStatus] = useState<ArticleStatus>('draft');
  const [editingAuthorName, setEditingAuthorName] = useState<string>('');
  const [editingPublishedAt, setEditingPublishedAt] = useState<string | undefined>(undefined);
  const [editingUpdatedAt, setEditingUpdatedAt] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [summary, setSummary] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [editorHtml, setEditorHtml] = useState('<p></p>');
  const [tiptapJson, setTiptapJson] = useState<Record<string, unknown>>({
    type: 'doc',
    content: [{ type: 'paragraph' }],
  });
  const [references, setReferences] = useState<ArticleReference[]>([]);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa7');
  const [seo, setSeo] = useState<ArticleSeoMetadata>({ ...DEFAULT_ARTICLE_SEO });
  const [tagsInput, setTagsInput] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [insertCitationReq, setInsertCitationReq] = useState<{
    index: number;
    nonce: number;
  } | null>(null);

  // Autosave & Preview State
  const [autosaveState, setAutosaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'error'>('idle');
  const editorSessionRef = useRef(0);
  const autosaveTimerRef = useRef<number | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewArticleOverride, setPreviewArticleOverride] = useState<CmsArticleRecord | null>(null);
  const referenceSectionRef = useRef<HTMLDivElement | null>(null);

  // Editorial List vs Editor Mode & Filters
  const [articleViewMode, setArticleViewMode] = useState<'list' | 'editor'>('list');
  const [articleSearch, setArticleSearch] = useState('');
  const [articleStatusFilter, setArticleStatusFilter] = useState<string>('all');
  const [articleCategoryFilter, setArticleCategoryFilter] = useState<string>('all');
  const [articleSort, setArticleSort] = useState<'updated_desc' | 'title_asc'>('updated_desc');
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
        service.listMedia(actor, { publicOnly: true }).catch(() => [] as CmsMediaRecord[]),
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

  const plainBodyText = useMemo(() => htmlToReadableMarkdown(editorHtml), [editorHtml]);
  const wordCount = useMemo(
    () => (plainBodyText.trim() ? plainBodyText.trim().split(/\s+/).length : 0),
    [plainBodyText],
  );
  const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

  const buildStructuredPayload = useCallback((): EditorialDocumentPayload => {
    const cleanTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    return {
      version: 2,
      tiptapJson,
      html: editorHtml,
      references,
      citationStyle,
      seo: {
        ...seo,
        tags: cleanTags,
      },
      scheduledAt: scheduledAt.trim() || undefined,
    };
  }, [tiptapJson, editorHtml, references, citationStyle, seo, tagsInput, scheduledAt]);

  useEffect(() => {
    if (
      !actor ||
      !editingArticleId ||
      autosaveState !== 'dirty' ||
      (editingStatus !== 'draft' && editingStatus !== 'in_review') ||
      !title.trim() ||
      !plainBodyText.trim()
    ) {
      return;
    }
    const isAdminActor = actor.role === 'super_admin' || actor.role === 'admin';
    const currentRecord = articles.find((a) => a.id === editingArticleId);
    const canAutosaveThis =
      isAdminActor ||
      (!currentRecord?.author_id || currentRecord.author_id === actor.id);
    if (!canAutosaveThis) {
      return;
    }

    let cancelled = false;
    const runSession = editorSessionRef.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        if (cancelled || runSession !== editorSessionRef.current) return;
        setAutosaveState('saving');
        try {
          const payload = buildStructuredPayload();
          const contentMd = buildContentMarkdownForSave(
            editorHtml,
            references,
            citationStyle,
          );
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
            content_markdown: contentMd,
            structured_content: JSON.stringify(payload),
            cover_image_url: coverImageUrl.trim() || undefined,
            status: editingStatus,
            isAutosave: true,
          });
          if (cancelled || runSession !== editorSessionRef.current) return;
          setAutosaveState('saved');
          setIsDirty(false);
        } catch (err) {
          if (cancelled || runSession !== editorSessionRef.current) return;
          // Stop retry loop on error; user must edit again or click Save manually.
          setAutosaveState('error');
          if (
            err instanceof CmsAuthError &&
            ['SESSION_EXPIRED', 'ACCOUNT_SUSPENDED', 'CONSUMER_FORBIDDEN'].includes(err.code)
          ) {
            handleServiceError(err);
          }
        }
      })();
    }, 2500);
    autosaveTimerRef.current = timer;
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (autosaveTimerRef.current === timer) {
        autosaveTimerRef.current = null;
      }
    };
  }, [
    actor,
    articles,
    editingArticleId,
    autosaveState,
    editingStatus,
    title,
    plainBodyText,
    slug,
    categoryId,
    summary,
    coverImageUrl,
    editorHtml,
    references,
    citationStyle,
    buildStructuredPayload,
    handleServiceError,
    service,
    setIsDirty,
  ]);

  const [articlePage, setArticlePage] = useState(1);
  const ARTICLES_PAGE_SIZE = 10;

  const articleStats = useMemo(() => {
    let published = 0;
    let inReview = 0;
    let draft = 0;
    for (const a of articles) {
      if (a.status === 'published') published += 1;
      else if (a.status === 'in_review') inReview += 1;
      else if (a.status === 'draft') draft += 1;
    }
    return { total: articles.length, published, inReview, draft };
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = articleSearch.trim().toLowerCase();
    const list = articles.filter((a) => {
      if (articleStatusFilter !== 'all' && a.status !== articleStatusFilter) return false;
      if (articleCategoryFilter !== 'all' && a.category_id !== articleCategoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.category_name.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (articleSort === 'title_asc') {
        return a.title.localeCompare(b.title, 'id');
      }
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [articles, articleSearch, articleStatusFilter, articleCategoryFilter, articleSort]);

  const articleTotalPages = Math.max(1, Math.ceil(filteredArticles.length / ARTICLES_PAGE_SIZE));
  const safeArticlePage = Math.min(articlePage, articleTotalPages);
  const pagedArticles = useMemo(
    () =>
      filteredArticles.slice(
        (safeArticlePage - 1) * ARTICLES_PAGE_SIZE,
        safeArticlePage * ARTICLES_PAGE_SIZE,
      ),
    [filteredArticles, safeArticlePage],
  );

  if (!actor) return null;

  const isAdminOrAbove = actor.role === 'super_admin' || actor.role === 'admin';
  const canPublish = checkPermission('articles:publish');
  const canArchive = checkPermission('articles:archive');
  const canUnpublish = isAdminOrAbove;
  const canDelete = checkPermission('articles:delete');
  const canWriteAnn = checkPermission('announcements:write');
  const canEditArticle = (art: CmsArticleRecord): boolean =>
    isAdminOrAbove ||
    ((art.status === 'draft' || art.status === 'in_review') &&
      (!art.author_id || art.author_id === actor.id));
  const canPublishArticle = (art: CmsArticleRecord): boolean =>
    canPublish &&
    (isAdminOrAbove
      ? art.status !== 'published'
      : art.status === 'draft' || art.status === 'in_review');

  const invalidatePendingAutosave = () => {
    editorSessionRef.current += 1;
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const markDirty = () => {
    setIsDirty(true);
    setAutosaveState('dirty');
  };

  const resetArticleForm = () => {
    invalidatePendingAutosave();
    setEditingArticleId(undefined);
    setEditingStatus('draft');
    setEditingAuthorName(actor.name);
    setEditingPublishedAt(undefined);
    setEditingUpdatedAt(undefined);
    setTitle('');
    setSlug('');
    setSummary('');
    setCoverImageUrl('');
    setEditorHtml('<p></p>');
    setTiptapJson({ type: 'doc', content: [{ type: 'paragraph' }] });
    setReferences([]);
    setCitationStyle('apa7');
    setSeo({ ...DEFAULT_ARTICLE_SEO });
    setTagsInput('');
    setScheduledAt('');
    setAutosaveState('idle');
    setIsDirty(false);
  };

  const openCreateArticle = () => {
    resetArticleForm();
    setActiveTab('articles');
    setArticleViewMode('editor');
  };

  const startEditArticle = (art: CmsArticleRecord) => {
    invalidatePendingAutosave();
    const parsed = parseArticleToEditorial(art);
    setEditingArticleId(art.id);
    setEditingStatus(art.status);
    setEditingAuthorName(art.author_name);
    setEditingPublishedAt(art.published_at);
    setEditingUpdatedAt(art.updated_at);
    setTitle(art.title);
    setSlug(art.slug);
    setCategoryId(art.category_id || categories[0]?.id || '');
    setSummary(art.summary);
    setCoverImageUrl(art.cover_image_url ?? '');
    setEditorHtml(parsed.html || '<p></p>');
    setTiptapJson(parsed.tiptapJson);
    setReferences(parsed.references);
    setCitationStyle(parsed.citationStyle);
    setSeo(parsed.seo);
    setTagsInput(parsed.seo.tags.join(', '));
    setScheduledAt(parsed.scheduledAt ?? '');
    setAutosaveState('saved');
    setIsDirty(false);
    setActiveTab('articles');
    setArticleViewMode('editor');
  };

  const handleUploadInlineImage = async (
    file: File,
  ): Promise<{ url: string; alt: string }> => {
    const uploaded = await service.uploadMedia(actor, {
      name: file.name,
      type: file.type,
      size: file.size,
      file,
      visibility: 'public',
    });
    const url = uploaded.public_url || uploaded.signed_url;
    if (!url) {
      throw new Error('URL publik gambar tidak tersedia.');
    }
    return { url, alt: file.name.replace(/\.[^.]+$/, '') };
  };

  const saveArticle = async (status: ArticleStatus) => {
    if (!title.trim() || !plainBodyText.trim()) {
      showToast('error', 'Judul dan isi artikel wajib diisi.');
      return;
    }
    if (coverImageUrl.trim() && !isSafeHttpsUrl(coverImageUrl.trim())) {
      showToast('error', 'URL gambar sampul harus berupa tautan HTTPS yang valid.');
      return;
    }

    const doSave = async () => {
      invalidatePendingAutosave();
      setSavingArticle(true);
      try {
        const payload = buildStructuredPayload();
        const contentMd = buildContentMarkdownForSave(
          editorHtml,
          references,
          citationStyle,
        );
        const saved = await service.upsertArticle(actor, {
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
          content_markdown: contentMd,
          structured_content: JSON.stringify(payload),
          cover_image_url: coverImageUrl.trim() || undefined,
          status,
        });
        showToast('success', `Artikel "${saved.title}" disimpan dengan status ${status}.`);
        setEditingArticleId(saved.id);
        setEditingStatus(saved.status);
        setEditingUpdatedAt(saved.updated_at);
        setEditingPublishedAt(saved.published_at);
        setAutosaveState('saved');
        setIsDirty(false);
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

  const duplicateCurrentArticle = async () => {
    if (!title.trim() || !plainBodyText.trim()) {
      showToast('error', 'Isi artikel terlebih dahulu sebelum menduplikasi.');
      return;
    }
    setSavingArticle(true);
    try {
      const payload = buildStructuredPayload();
      const contentMd = buildContentMarkdownForSave(
        editorHtml,
        references,
        citationStyle,
      );
      const copyTitle = `${title.trim()} (Salinan)`;
      const copySlug = `${slug.trim() || 'artikel'}-salinan-${Date.now().toString().slice(-4)}`;
      const duplicated = await service.upsertArticle(actor, {
        title: copyTitle,
        slug: copySlug,
        category_id: categoryId,
        summary: summary.trim(),
        content_markdown: contentMd,
        structured_content: JSON.stringify(payload),
        cover_image_url: coverImageUrl.trim() || undefined,
        status: 'draft',
      });
      showToast('success', `Artikel diduplikasi sebagai draf "${duplicated.title}".`);
      await loadData();
      startEditArticle(duplicated);
    } catch (err) {
      handleServiceError(err);
    } finally {
      setSavingArticle(false);
    }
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

  const currentCategoryName =
    categories.find((c) => c.id === categoryId)?.name ?? 'Umum';

  const qualityChecks = [
    { label: 'Judul jelas (minimal 10 karakter)', ok: title.trim().length >= 10 },
    { label: 'Ringkasan/excerpt terisi (min 20 karakter)', ok: summary.trim().length >= 20 },
    { label: 'Isi artikel memadai (minimal 80 karakter)', ok: plainBodyText.trim().length >= 80 },
    { label: 'Minimal 1 referensi sumber terstruktur', ok: references.length >= 1 },
    {
      label: 'Gambar sampul HTTPS valid (opsional)',
      ok: !coverImageUrl.trim() || isSafeHttpsUrl(coverImageUrl.trim()),
    },
  ];

  const previewSource = previewArticleOverride
    ? parseArticleToEditorial(previewArticleOverride)
    : null;

  const hasActiveArticleFilter =
    articleSearch.trim() !== '' ||
    articleStatusFilter !== 'all' ||
    articleCategoryFilter !== 'all' ||
    articleSort !== 'updated_desc';

  return (
    <div className="neo-stack">
      <PageHeader
        title="Artikel & Editorial"
        subtitle="Kelola artikel edukasi gizi, referensi ilmiah, kategori, dan pengumuman aplikasi mobile."
        actions={
          activeTab === 'articles' ? (
            articleViewMode === 'list' ? (
              <button
                type="button"
                data-testid="btn-create-article"
                className="neo-btn neo-btn-lime"
                onClick={openCreateArticle}
              >
                <Plus size={16} aria-hidden="true" />
                <span>Buat Artikel</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="btn-back-to-articles"
                className="neo-btn"
                onClick={() => setArticleViewMode('list')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Kembali ke Daftar</span>
              </button>
            )
          ) : undefined
        }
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

      {/* TAB 1: EDITORIAL LIST OR STUDIO EDITOR */}
      {activeTab === 'articles' && (
        <div className="neo-stack">
          {articleViewMode === 'editor' && (
          <>
          {/* C. Editorial Actions Bar */}
          <div className="neo-editorial-topbar">
            <div className="neo-row">
              <ArticleStatusBadge status={editingStatus} />
              <span
                className={`neo-autosave-pill ${
                  autosaveState === 'dirty' || autosaveState === 'error'
                    ? 'is-dirty'
                    : autosaveState === 'saved'
                      ? 'is-saved'
                      : ''
                }`}
                data-testid="autosave-status"
              >
                {autosaveState === 'saving'
                  ? 'Menyimpan otomatis...'
                  : autosaveState === 'error'
                    ? 'Autosave gagal — simpan manual'
                    : autosaveState === 'dirty'
                      ? 'Perubahan belum disimpan'
                      : autosaveState === 'saved'
                        ? 'Tersimpan'
                        : 'Draf baru'}
              </span>
              <span className="neo-field-help" style={{ margin: 0 }}>
                {wordCount} kata · {readingTimeMinutes} menit baca
              </span>
            </div>

            <div className="neo-row">
              {editingArticleId && (
                <button
                  type="button"
                  className="neo-btn neo-btn-sm"
                  onClick={resetArticleForm}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Artikel Baru</span>
                </button>
              )}
              {editingArticleId && (
                <button
                  type="button"
                  data-testid="btn-duplicate-article"
                  className="neo-btn neo-btn-sm"
                  disabled={savingArticle}
                  onClick={() => void duplicateCurrentArticle()}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>Duplikat</span>
                </button>
              )}
              <button
                type="button"
                data-testid="btn-preview-article"
                className="neo-btn neo-btn-sm"
                onClick={() => {
                  setPreviewArticleOverride(null);
                  setPreviewOpen(true);
                }}
              >
                <Eye size={14} aria-hidden="true" />
                <span>Pratinjau</span>
              </button>
              <button
                type="button"
                data-testid="btn-save-draft"
                className="neo-btn neo-btn-sm"
                disabled={savingArticle}
                onClick={() => void saveArticle('draft')}
              >
                <Save size={14} aria-hidden="true" />
                <span>Simpan Draf</span>
              </button>
              <button
                type="button"
                data-testid="btn-submit-review"
                className="neo-btn neo-btn-sm neo-btn-hazard"
                disabled={savingArticle}
                onClick={() => void saveArticle('in_review')}
              >
                <Send size={14} aria-hidden="true" />
                <span>Ajukan Review</span>
              </button>
              {canUnpublish && editingStatus === 'published' && (
                <button
                  type="button"
                  data-testid="btn-unpublish-article"
                  className="neo-btn neo-btn-sm"
                  disabled={savingArticle}
                  onClick={() => void saveArticle('draft')}
                >
                  Batalkan Terbit
                </button>
              )}
              <button
                type="button"
                data-testid="btn-publish-article"
                className="neo-btn neo-btn-sm neo-btn-lime"
                disabled={!canPublish || savingArticle}
                title={
                  canPublish
                    ? 'Terbitkan artikel langsung ke aplikasi mobile'
                    : 'Memerlukan izin articles:publish dari Super Admin'
                }
                onClick={() => void saveArticle('published')}
              >
                Terbitkan
              </button>
            </div>
          </div>

          {/* A. Main Writing Canvas + B. Publishing Sidebar */}
          <div className="neo-editorial-workspace">
            <div className="neo-stack">
              <section className="neo-card neo-stack" aria-label="Kanvas Penulisan Artikel">
                <div className="neo-field">
                  <label className="sr-only" htmlFor="article-title">
                    Judul Artikel
                  </label>
                  <input
                    id="article-title"
                    data-testid="input-article-title"
                    className="neo-title-input-editorial"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      markDirty();
                    }}
                    placeholder="Tulis judul artikel edukasi gizi..."
                  />
                </div>

                <div className="neo-field">
                  <label className="sr-only" htmlFor="article-summary">
                    Ringkasan Singkat
                  </label>
                  <textarea
                    id="article-summary"
                    data-testid="input-article-summary"
                    className="neo-excerpt-input-editorial"
                    rows={2}
                    value={summary}
                    onChange={(e) => {
                      setSummary(e.target.value);
                      markDirty();
                    }}
                    placeholder="Ringkasan editorial (1–2 kalimat yang tampil di daftar artikel & pratinjau)..."
                  />
                </div>

                {coverImageUrl.trim() && isSafeHttpsUrl(coverImageUrl.trim()) && (
                  <figure className="neo-reader-cover" style={{ marginBottom: 0 }}>
                    <img
                      src={coverImageUrl.trim()}
                      alt={seo.imageAltText || title || 'Gambar sampul artikel'}
                      style={{ maxHeight: 240 }}
                    />
                    {seo.imageAltText && <figcaption>{seo.imageAltText}</figcaption>}
                  </figure>
                )}

                <Suspense
                  fallback={
                    <div className="neo-stack-sm" data-testid="tiptap-loading-fallback">
                      <SkeletonBlock height={44} />
                      <SkeletonBlock height={280} />
                      <p className="neo-help">Memuat editor artikel...</p>
                    </div>
                  }
                >
                  <TipTapEditor
                    html={editorHtml}
                    references={references}
                    onChange={(nextHtml, nextJson) => {
                      setEditorHtml(nextHtml);
                      setTiptapJson(nextJson);
                      markDirty();
                    }}
                    onUploadImage={handleUploadInlineImage}
                    onOpenReferenceModal={() => {
                      referenceSectionRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      });
                    }}
                    insertCitationRequest={insertCitationReq}
                  />
                </Suspense>
              </section>

              {/* Structured Citation & Reference Manager */}
              <div ref={referenceSectionRef}>
                <ReferenceManager
                  references={references}
                  citationStyle={citationStyle}
                  onChangeStyle={(nextStyle) => {
                    setCitationStyle(nextStyle);
                    markDirty();
                  }}
                  onChangeReferences={(nextRefs, indexMap) => {
                    setReferences(nextRefs);
                    if (indexMap) {
                      setEditorHtml((prev) =>
                        renumberInlineCitationsInHtml(prev, indexMap),
                      );
                    }
                    markDirty();
                  }}
                  onInsertCitation={(idx) =>
                    setInsertCitationReq({ index: idx, nonce: Date.now() })
                  }
                />
              </div>
            </div>

            {/* B. Publishing Sidebar */}
            <aside className="neo-stack" aria-label="Panel Pengaturan Artikel">
              <div className="neo-sidebar-tabs" role="tablist" aria-label="Pengaturan Editorial">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === 'content'}
                  className={`neo-sidebar-tab ${sidebarTab === 'content' ? 'active' : ''}`}
                  onClick={() => setSidebarTab('content')}
                >
                  Konten
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === 'seo'}
                  className={`neo-sidebar-tab ${sidebarTab === 'seo' ? 'active' : ''}`}
                  onClick={() => setSidebarTab('seo')}
                >
                  SEO
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === 'publishing'}
                  className={`neo-sidebar-tab ${sidebarTab === 'publishing' ? 'active' : ''}`}
                  onClick={() => setSidebarTab('publishing')}
                >
                  Penerbitan
                </button>
              </div>

              {sidebarTab === 'content' && (
                <section className="neo-card neo-stack-sm">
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
                        markDirty();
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

                  <div className="neo-field">
                    <label className="neo-label" htmlFor="article-tags">
                      Tags (pisahkan dengan koma)
                    </label>
                    <input
                      id="article-tags"
                      data-testid="input-article-tags"
                      className="neo-input"
                      value={tagsInput}
                      onChange={(e) => {
                        setTagsInput(e.target.value);
                        markDirty();
                      }}
                      placeholder="gizi seimbang, kalori, makanan Indonesia"
                    />
                    {tagsInput.trim() && (
                      <div className="neo-tag-chips" style={{ marginTop: 6 }}>
                        {tagsInput
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean)
                          .map((tag) => (
                            <span key={tag} className="neo-badge neo-badge-neutral">
                              #{tag}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="neo-field">
                    <label className="neo-label" htmlFor="article-cover">
                      Gambar Sampul (HTTPS Publik)
                    </label>
                    <input
                      id="article-cover"
                      className="neo-input"
                      value={coverImageUrl}
                      onChange={(e) => {
                        setCoverImageUrl(e.target.value);
                        markDirty();
                      }}
                      placeholder="https://..."
                    />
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
                          markDirty();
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

                  <div className="neo-field">
                    <label className="neo-label" htmlFor="article-cover-alt">
                      Alt Text Gambar Sampul
                    </label>
                    <input
                      id="article-cover-alt"
                      className="neo-input"
                      value={seo.imageAltText}
                      onChange={(e) => {
                        setSeo({ ...seo, imageAltText: e.target.value });
                        markDirty();
                      }}
                      placeholder="Deskripsi singkat foto sampul untuk aksesibilitas"
                    />
                  </div>

                  <div className="neo-field">
                    <span className="neo-label">Penulis</span>
                    <div className="neo-field-help" style={{ margin: 0 }}>
                      {editingAuthorName || actor.name}
                    </div>
                  </div>
                </section>
              )}

              {sidebarTab === 'seo' && (
                <section className="neo-card neo-stack-sm">
                  <div className="neo-field">
                    <label className="neo-label" htmlFor="seo-title">
                      SEO Title
                    </label>
                    <input
                      id="seo-title"
                      data-testid="input-seo-title"
                      className="neo-input"
                      value={seo.seoTitle}
                      onChange={(e) => {
                        setSeo({ ...seo, seoTitle: e.target.value });
                        markDirty();
                      }}
                      placeholder={title || 'Judul optimal mesin pencari'}
                    />
                  </div>

                  <div className="neo-field">
                    <label className="neo-label" htmlFor="seo-meta-desc">
                      Meta Description ({seo.metaDescription.length}/160)
                    </label>
                    <textarea
                      id="seo-meta-desc"
                      data-testid="input-seo-meta-description"
                      className="neo-textarea"
                      rows={3}
                      value={seo.metaDescription}
                      onChange={(e) => {
                        setSeo({ ...seo, metaDescription: e.target.value });
                        markDirty();
                      }}
                      placeholder={summary || 'Ringkasan 140–160 karakter untuk hasil pencarian'}
                    />
                  </div>

                  <div className="neo-field">
                    <label className="neo-label" htmlFor="article-slug">
                      URL Slug
                    </label>
                    <input
                      id="article-slug"
                      data-testid="input-article-slug"
                      className="neo-input neo-mono"
                      value={slug}
                      onChange={(e) => {
                        setSlug(e.target.value);
                        markDirty();
                      }}
                      placeholder="otomatis-dari-judul"
                    />
                  </div>

                  <div className="neo-field">
                    <label className="neo-label" htmlFor="seo-primary-kw">
                      Kata Kunci Utama
                    </label>
                    <input
                      id="seo-primary-kw"
                      className="neo-input"
                      value={seo.primaryKeyword}
                      onChange={(e) => {
                        setSeo({ ...seo, primaryKeyword: e.target.value });
                        markDirty();
                      }}
                      placeholder="Contoh: kalori nasi goreng"
                    />
                  </div>

                  <div className="neo-stack-sm">
                    <span className="neo-label">Pratinjau Berbagi Sosial</span>
                    <div className="neo-social-preview">
                      {coverImageUrl.trim() && isSafeHttpsUrl(coverImageUrl.trim()) && (
                        <img
                          src={coverImageUrl.trim()}
                          alt=""
                          style={{ width: '100%', height: 110, objectFit: 'cover' }}
                        />
                      )}
                      <div className="neo-social-preview-body">
                        <div style={{ fontSize: 11, color: 'var(--neo-ink-muted)' }}>
                          oopsieeats.app/artikel/{slug || 'judul-artikel'}
                        </div>
                        <div style={{ fontWeight: 800, fontSize: 13.5, marginTop: 2 }}>
                          {seo.seoTitle || title || 'Judul Artikel OopsieEats'}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--neo-ink-secondary)', marginTop: 3 }}>
                          {seo.metaDescription || summary || 'Deskripsi artikel edukasi gizi OopsieEats.'}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {sidebarTab === 'publishing' && (
                <section className="neo-card neo-stack-sm">
                  <div className="neo-row-between">
                    <span className="neo-label">Status Saat Ini</span>
                    <ArticleStatusBadge status={editingStatus} />
                  </div>

                  <div className="neo-field">
                    <label className="neo-label" htmlFor="article-scheduled-at">
                      Rencana Waktu Terbit
                    </label>
                    <input
                      id="article-scheduled-at"
                      type="datetime-local"
                      className="neo-input"
                      value={scheduledAt}
                      onChange={(e) => {
                        setScheduledAt(e.target.value);
                        markDirty();
                      }}
                    />
                    <FieldHelp>
                      Tanggal ini disimpan sebagai catatan editorial. Gunakan tombol Terbitkan untuk menerbitkan artikel.
                    </FieldHelp>
                  </div>

                  <div className="neo-field">
                    <span className="neo-label">Riwayat Waktu</span>
                    <div className="neo-field-help" style={{ margin: 0 }}>
                      <div>Terbit: {editingPublishedAt ? formatWibDateTime(editingPublishedAt) : 'Belum diterbitkan'}</div>
                      <div>Diperbarui: {editingUpdatedAt ? formatWibDateTime(editingUpdatedAt) : 'Baru'}</div>
                    </div>
                  </div>

                  <div className="neo-stack-sm" style={{ borderTop: 'var(--neo-border-thin)', paddingTop: 10 }}>
                    <h3 className="neo-section-title" style={{ margin: 0, fontSize: '0.92rem' }}>
                      Checklist Kualitas Editorial
                    </h3>
                    {qualityChecks.map((item) => (
                      <div key={item.label} className="neo-row" style={{ fontSize: '0.82rem' }}>
                        <CheckCircle2
                          size={15}
                          aria-hidden="true"
                          style={{
                            color: item.ok ? 'var(--neo-green)' : 'var(--neo-ink-muted)',
                            flexShrink: 0,
                          }}
                        />
                        <span>{item.label}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </aside>
          </div>
          </>
          )}

          {/* Articles List View */}
          {articleViewMode === 'list' && (
          <div className="neo-stack">
            {/* Content Overview */}
            <div className="neo-overview-strip" aria-label="Ringkasan Artikel">
              <button
                type="button"
                className={`neo-overview-item ${articleStatusFilter === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setArticleStatusFilter('all');
                  setArticlePage(1);
                }}
              >
                <span className="neo-overview-label">Total Artikel</span>
                <span className="neo-overview-val">{articleStats.total}</span>
              </button>
              <button
                type="button"
                className={`neo-overview-item ${articleStatusFilter === 'published' ? 'active' : ''}`}
                onClick={() => {
                  setArticleStatusFilter('published');
                  setArticlePage(1);
                }}
              >
                <span className="neo-overview-label">Terbit</span>
                <span className="neo-overview-val">{articleStats.published}</span>
              </button>
              <button
                type="button"
                className={`neo-overview-item ${articleStatusFilter === 'in_review' ? 'active' : ''}`}
                onClick={() => {
                  setArticleStatusFilter('in_review');
                  setArticlePage(1);
                }}
              >
                <span className="neo-overview-label">Menunggu Review</span>
                <span className="neo-overview-val">{articleStats.inReview}</span>
              </button>
              <button
                type="button"
                className={`neo-overview-item ${articleStatusFilter === 'draft' ? 'active' : ''}`}
                onClick={() => {
                  setArticleStatusFilter('draft');
                  setArticlePage(1);
                }}
              >
                <span className="neo-overview-label">Draf</span>
                <span className="neo-overview-val">{articleStats.draft}</span>
              </button>
            </div>

            <section className="neo-card neo-stack" aria-label="Daftar Artikel">
              <div className="neo-filter-bar">
                <input
                  type="search"
                  data-testid="input-article-search"
                  aria-label="Cari artikel"
                  className="neo-input"
                  style={{ flex: '1 1 220px' }}
                  placeholder="Cari judul, ringkasan, atau kategori..."
                  value={articleSearch}
                  onChange={(e) => {
                    setArticleSearch(e.target.value);
                    setArticlePage(1);
                  }}
                />
                <select
                  aria-label="Filter status artikel"
                  className="neo-select"
                  style={{ width: 'auto', minWidth: 165 }}
                  value={articleStatusFilter}
                  onChange={(e) => {
                    setArticleStatusFilter(e.target.value);
                    setArticlePage(1);
                  }}
                >
                  <option value="all">Semua Status ({articles.length})</option>
                  <option value="draft">Draf</option>
                  <option value="in_review">Menunggu Review</option>
                  <option value="published">Terbit</option>
                  <option value="archived">Diarsipkan</option>
                </select>
                <select
                  aria-label="Filter kategori artikel"
                  className="neo-select"
                  style={{ width: 'auto', minWidth: 165 }}
                  value={articleCategoryFilter}
                  onChange={(e) => {
                    setArticleCategoryFilter(e.target.value);
                    setArticlePage(1);
                  }}
                >
                  <option value="all">Semua Kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Urutkan artikel"
                  className="neo-select"
                  style={{ width: 'auto', minWidth: 165 }}
                  value={articleSort}
                  onChange={(e) => {
                    setArticleSort(e.target.value as 'updated_desc' | 'title_asc');
                    setArticlePage(1);
                  }}
                >
                  <option value="updated_desc">Terbaru Diperbarui</option>
                  <option value="title_asc">Judul A–Z</option>
                </select>
                {hasActiveArticleFilter && (
                  <button
                    type="button"
                    className="neo-btn neo-btn-sm"
                    onClick={() => {
                      setArticleSearch('');
                      setArticleStatusFilter('all');
                      setArticleCategoryFilter('all');
                      setArticleSort('updated_desc');
                      setArticlePage(1);
                    }}
                  >
                    <X size={14} aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {loading ? (
                <div className="neo-stack-sm">
                  <SkeletonBlock height={56} />
                  <SkeletonBlock height={56} />
                  <SkeletonBlock height={56} />
                </div>
              ) : filteredArticles.length === 0 ? (
                <EmptyState
                  title={articles.length === 0 ? 'Belum ada artikel' : 'Tidak ada artikel yang cocok'}
                  description={
                    articles.length === 0
                      ? 'Mulai tulis artikel edukasi gizi pertama Anda untuk pengguna aplikasi mobile.'
                      : 'Ubah kata kunci pencarian atau reset filter untuk melihat artikel lainnya.'
                  }
                  actionLabel={hasActiveArticleFilter ? 'Reset Filter' : 'Buat Artikel'}
                  onAction={
                    hasActiveArticleFilter
                      ? () => {
                          setArticleSearch('');
                          setArticleStatusFilter('all');
                          setArticleCategoryFilter('all');
                          setArticleSort('updated_desc');
                          setArticlePage(1);
                        }
                      : openCreateArticle
                  }
                />
              ) : (
                <>
                  {!isMobile ? (
                  <div className="neo-table-wrap">
                    <table className="neo-table">
                      <thead>
                        <tr>
                          <th style={{ width: '44%' }}>Artikel</th>
                          <th>Kategori</th>
                          <th>Status</th>
                          <th>Diperbarui</th>
                          <th>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedArticles.map((art) => {
                          const hasThumb = Boolean(art.cover_image_url && isSafeHttpsUrl(art.cover_image_url));
                          return (
                            <tr key={art.id} data-testid={`article-row-${art.id}`}>
                              <td>
                                <div className="neo-article-cell">
                                  {hasThumb ? (
                                    <img
                                      src={art.cover_image_url}
                                      alt=""
                                      className="neo-article-thumb"
                                      loading="lazy"
                                      referrerPolicy="no-referrer"
                                      onError={(e) => {
                                        e.currentTarget.style.display = 'none';
                                      }}
                                    />
                                  ) : (
                                    <span className="neo-article-thumb-placeholder" aria-hidden="true">
                                      <ImageIcon size={16} />
                                    </span>
                                  )}
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 700, color: 'var(--neo-ink)' }}>{art.title}</div>
                                    {art.summary && (
                                      <div className="neo-muted-sm neo-truncate" style={{ maxWidth: 420 }}>
                                        {art.summary}
                                      </div>
                                    )}
                                    <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-muted)', marginTop: 2 }}>
                                      {art.author_name} · /{art.slug}
                                    </div>
                                  </div>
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
                                  {canEditArticle(art) && (
                                    <button
                                      type="button"
                                      data-testid={`btn-edit-article-${art.id}`}
                                      className="neo-btn neo-btn-sm"
                                      onClick={() => startEditArticle(art)}
                                    >
                                      Edit
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="neo-btn neo-btn-sm"
                                    onClick={() => {
                                      setPreviewArticleOverride(art);
                                      setPreviewOpen(true);
                                    }}
                                  >
                                    <Eye size={13} aria-hidden="true" />
                                    <span>Baca</span>
                                  </button>
                                  {canEditArticle(art) && art.status === 'draft' && (
                                    <button
                                      type="button"
                                      data-testid={`btn-to-review-${art.id}`}
                                      className="neo-btn neo-btn-sm neo-btn-hazard"
                                      onClick={() => requestStatusChange(art, 'in_review')}
                                    >
                                      Ajukan Review
                                    </button>
                                  )}
                                  {canEditArticle(art) && art.status === 'in_review' && (
                                    <button
                                      type="button"
                                      className="neo-btn neo-btn-sm"
                                      onClick={() => requestStatusChange(art, 'draft')}
                                    >
                                      Ke Draf
                                    </button>
                                  )}
                                  {canPublishArticle(art) && (
                                    <button
                                      type="button"
                                      data-testid={`btn-to-publish-${art.id}`}
                                      className="neo-btn neo-btn-sm neo-btn-lime"
                                      onClick={() => requestStatusChange(art, 'published')}
                                    >
                                      Terbitkan
                                    </button>
                                  )}
                                  {canArchive && art.status === 'published' && (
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
                                      aria-label={`Hapus artikel ${art.title}`}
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
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  ) : (
                  <div className="neo-mobile-cards" aria-label="Daftar Artikel Mobile">
                    {pagedArticles.map((art) => {
                      const hasThumb = Boolean(art.cover_image_url && isSafeHttpsUrl(art.cover_image_url));
                      return (
                        <article key={`m-art-${art.id}`} className="neo-mobile-card-item">
                          <div className="neo-mobile-card-head">
                            <div className="neo-article-cell">
                              {hasThumb ? (
                                <img
                                  src={art.cover_image_url}
                                  alt=""
                                  className="neo-article-thumb"
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              ) : (
                                <span className="neo-article-thumb-placeholder" aria-hidden="true">
                                  <ImageIcon size={16} />
                                </span>
                              )}
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 700 }}>{art.title}</div>
                                <div className="neo-muted-sm">
                                  {art.category_name} · {art.author_name}
                                </div>
                              </div>
                            </div>
                            <ArticleStatusBadge status={art.status} />
                          </div>
                          <div className="neo-mobile-card-meta">
                            <span>Diperbarui {formatWibDateTime(art.updated_at)}</span>
                          </div>
                          <div className="neo-mobile-card-actions">
                            <button
                              type="button"
                              className="neo-btn neo-btn-sm"
                              onClick={() => startEditArticle(art)}
                            >
                              <PenLine size={14} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="neo-btn neo-btn-sm"
                              onClick={() => {
                                setPreviewArticleOverride(art);
                                setPreviewOpen(true);
                              }}
                            >
                              <Eye size={14} aria-hidden="true" />
                              <span>Baca</span>
                            </button>
                            {canPublish && art.status !== 'published' && (
                              <button
                                type="button"
                                className="neo-btn neo-btn-sm neo-btn-lime"
                                onClick={() => requestStatusChange(art, 'published')}
                              >
                                Terbitkan
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                aria-label={`Hapus artikel ${art.title}`}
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
                        </article>
                      );
                    })}
                  </div>
                  )}

                  <PaginationBar
                    page={safeArticlePage}
                    totalPages={articleTotalPages}
                    totalItems={filteredArticles.length}
                    pageSize={ARTICLES_PAGE_SIZE}
                    onPageChange={setArticlePage}
                    itemLabel="artikel"
                  />
                </>
              )}
            </section>
          </div>
          )}

          {/* Live Desktop & Mobile Preview Modal (uses shared ArticleRenderer) */}
          {previewOpen && (
            <div
              className="neo-preview-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Pratinjau Artikel"
              data-testid="live-preview-modal"
            >
              <div className="neo-preview-dialog">
                <div className="neo-preview-toolbar">
                  <div className="neo-row">
                    <strong>Pratinjau Publikasi</strong>
                    <button
                      type="button"
                      data-testid="btn-preview-desktop"
                      className={`neo-btn neo-btn-sm ${previewViewport === 'desktop' ? 'neo-btn-lime' : ''}`}
                      onClick={() => setPreviewViewport('desktop')}
                    >
                      <Monitor size={14} />
                      <span>Desktop</span>
                    </button>
                    <button
                      type="button"
                      data-testid="btn-preview-mobile"
                      className={`neo-btn neo-btn-sm ${previewViewport === 'mobile' ? 'neo-btn-lime' : ''}`}
                      onClick={() => setPreviewViewport('mobile')}
                    >
                      <Smartphone size={14} />
                      <span>Mobile (375px)</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    data-testid="btn-close-preview"
                    className="neo-btn neo-btn-sm"
                    onClick={() => setPreviewOpen(false)}
                  >
                    <X size={14} />
                    <span>Tutup</span>
                  </button>
                </div>

                <div className="neo-preview-scroll">
                  <ArticleRenderer
                    title={previewArticleOverride?.title ?? title}
                    summary={previewArticleOverride?.summary ?? summary}
                    categoryName={
                      previewArticleOverride?.category_name ?? currentCategoryName
                    }
                    authorName={
                      previewArticleOverride?.author_name ??
                      (editingAuthorName || actor.name)
                    }
                    coverImageUrl={
                      previewArticleOverride?.cover_image_url ??
                      (coverImageUrl.trim() || undefined)
                    }
                    coverImageAlt={
                      previewSource?.seo.imageAltText ?? seo.imageAltText
                    }
                    htmlContent={previewSource?.html ?? editorHtml}
                    references={previewSource?.references ?? references}
                    citationStyle={previewSource?.citationStyle ?? citationStyle}
                    publishedAt={
                      previewArticleOverride?.published_at ?? editingPublishedAt
                    }
                    updatedAt={
                      previewArticleOverride?.updated_at ?? editingUpdatedAt
                    }
                    readingTimeMinutes={readingTimeMinutes}
                    viewportMode={previewViewport}
                  />
                </div>
              </div>
            </div>
          )}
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
