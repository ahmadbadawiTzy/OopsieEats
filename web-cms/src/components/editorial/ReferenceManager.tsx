import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Edit3,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import {
  ArticleReference,
  CitationStyle,
  ReferenceSourceType,
} from '../../types/editorial';
import {
  buildDoiUrl,
  formatReferenceParts,
  validateReference,
} from '../../utils/citationFormatter';

interface ReferenceManagerProps {
  references: ArticleReference[];
  citationStyle: CitationStyle;
  onChangeStyle: (style: CitationStyle) => void;
  onChangeReferences: (
    next: ArticleReference[],
    indexMap?: Map<number, number | null>,
  ) => void;
  onInsertCitation: (index: number) => void;
}

const EMPTY_FORM: Omit<ArticleReference, 'id'> = {
  title: '',
  author: '',
  publicationDate: '',
  publisher: '',
  sourceType: 'government',
  doi: '',
  url: '',
  accessDate: '',
  description: '',
};

const SOURCE_TYPE_LABELS: Record<ReferenceSourceType, string> = {
  government: 'Lembaga Pemerintah (Kemenkes / BPOM)',
  organization: 'Organisasi Kesehatan (WHO / FAO)',
  journal: 'Jurnal Ilmiah Peer-Reviewed',
  book: 'Buku / Pedoman Resmi',
  web: 'Situs / Basis Data Resmi',
};

export const ReferenceManager: React.FC<ReferenceManagerProps> = ({
  references,
  citationStyle,
  onChangeStyle,
  onChangeReferences,
  onInsertCitation,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Omit<ArticleReference, 'id'>>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return references
      .map((ref, idx) => ({ ref, index: idx + 1 }))
      .filter(({ ref }) => {
        if (!q) return true;
        return (
          ref.title.toLowerCase().includes(q) ||
          ref.author.toLowerCase().includes(q) ||
          (ref.doi ?? '').toLowerCase().includes(q)
        );
      });
  }, [references, search]);

  const startNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setShowForm(true);
  };

  const startEdit = (ref: ArticleReference) => {
    setEditingId(ref.id);
    setForm({
      title: ref.title,
      author: ref.author,
      publicationDate: ref.publicationDate,
      publisher: ref.publisher,
      sourceType: ref.sourceType,
      doi: ref.doi ?? '',
      url: ref.url ?? '',
      accessDate: ref.accessDate ?? '',
      description: ref.description ?? '',
    });
    setFormError(null);
    setShowForm(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const candidate: ArticleReference = {
      id: editingId ?? `ref-${Date.now()}`,
      ...form,
      title: form.title.trim(),
      author: form.author.trim(),
      publicationDate: form.publicationDate.trim(),
      publisher: form.publisher.trim(),
      doi: form.doi?.trim() || undefined,
      url: form.url?.trim() || undefined,
      accessDate: form.accessDate?.trim() || undefined,
      description: form.description?.trim() || undefined,
    };

    const issues = validateReference(candidate);
    if (issues.length > 0) {
      setFormError(issues[0]);
      return;
    }

    const next = editingId
      ? references.map((r) => (r.id === editingId ? candidate : r))
      : [...references, candidate];

    onChangeReferences(next);
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
  };

  const moveReference = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= references.length) return;
    const next = [...references];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);

    const indexMap = new Map<number, number | null>();
    references.forEach((r, oldZeroIdx) => {
      const newZeroIdx = next.findIndex((nr) => nr.id === r.id);
      indexMap.set(oldZeroIdx + 1, newZeroIdx + 1);
    });

    onChangeReferences(next, indexMap);
  };

  const deleteReference = (id: string) => {
    const next = references.filter((r) => r.id !== id);
    const indexMap = new Map<number, number | null>();
    references.forEach((r, oldZeroIdx) => {
      if (r.id === id) {
        indexMap.set(oldZeroIdx + 1, null);
      } else {
        const newZeroIdx = next.findIndex((nr) => nr.id === r.id);
        indexMap.set(oldZeroIdx + 1, newZeroIdx + 1);
      }
    });
    onChangeReferences(next, indexMap);
  };

  return (
    <section
      className="neo-card neo-stack"
      aria-label="Manajemen Sitasi dan Referensi"
      data-testid="reference-manager"
    >
      <div className="neo-row-between" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <div className="neo-row">
          <BookOpen size={18} aria-hidden="true" />
          <div>
            <h3 className="neo-section-title" style={{ margin: 0 }}>
              Manajer Referensi &amp; Sitasi ({references.length})
            </h3>
            <p className="neo-field-help" style={{ margin: 0 }}>
              Penomoran otomatis sinkron dengan sitasi inline [1], [2], [3] di artikel.
            </p>
          </div>
        </div>

        <div className="neo-row">
          <label htmlFor="citation-style-select" className="sr-only">
            Gaya Sitasi
          </label>
          <select
            id="citation-style-select"
            data-testid="select-citation-style"
            className="neo-select"
            style={{ width: 'auto', minWidth: '160px' }}
            value={citationStyle}
            onChange={(e) => onChangeStyle(e.target.value as CitationStyle)}
          >
            <option value="apa7">Gaya: APA 7th Edition</option>
            <option value="vancouver">Gaya: Vancouver</option>
            <option value="numbered">Gaya: Numbered Editorial</option>
          </select>

          <button
            type="button"
            data-testid="btn-add-reference"
            className="neo-btn neo-btn-sm neo-btn-lime"
            onClick={startNew}
          >
            <Plus size={14} />
            <span>Tambah Referensi</span>
          </button>
        </div>
      </div>

      {/* Add / Edit Reference Form */}
      {showForm && (
        <form
          onSubmit={handleSave}
          className="neo-ref-form neo-stack"
          data-testid="reference-form"
        >
          <div className="neo-row-between">
            <strong>{editingId ? 'Edit Referensi' : 'Referensi Baru'}</strong>
            <button
              type="button"
              className="neo-btn neo-btn-sm"
              onClick={() => setShowForm(false)}
            >
              Batal
            </button>
          </div>

          <div className="neo-grid-2">
            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-title">
                Judul Sumber / Dokumen *
              </label>
              <input
                id="ref-title"
                data-testid="input-ref-title"
                className="neo-input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Contoh: Tabel Komposisi Pangan Indonesia (TKPI) 2020"
              />
            </div>

            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-author">
                Penulis atau Organisasi *
              </label>
              <input
                id="ref-author"
                data-testid="input-ref-author"
                className="neo-input"
                value={form.author}
                onChange={(e) => setForm({ ...form, author: e.target.value })}
                placeholder="Contoh: Kementerian Kesehatan Republik Indonesia"
              />
            </div>
          </div>

          <div className="neo-grid-3">
            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-date">
                Tahun / Tanggal Publikasi
              </label>
              <input
                id="ref-date"
                data-testid="input-ref-date"
                className="neo-input"
                value={form.publicationDate}
                onChange={(e) =>
                  setForm({ ...form, publicationDate: e.target.value })
                }
                placeholder="Contoh: 2020"
              />
            </div>

            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-publisher">
                Penerbit / Jurnal
              </label>
              <input
                id="ref-publisher"
                data-testid="input-ref-publisher"
                className="neo-input"
                value={form.publisher}
                onChange={(e) => setForm({ ...form, publisher: e.target.value })}
                placeholder="Contoh: Direktorat Gizi Masyarakat"
              />
            </div>

            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-source-type">
                Jenis Sumber
              </label>
              <select
                id="ref-source-type"
                className="neo-select"
                value={form.sourceType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    sourceType: e.target.value as ReferenceSourceType,
                  })
                }
              >
                {Object.entries(SOURCE_TYPE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="neo-grid-3">
            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-doi">
                DOI (Opsional)
              </label>
              <input
                id="ref-doi"
                data-testid="input-ref-doi"
                className="neo-input"
                value={form.doi}
                onChange={(e) => setForm({ ...form, doi: e.target.value })}
                placeholder="10.1016/j.example.2024.01"
              />
            </div>

            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-url">
                URL Sumber (Opsional)
              </label>
              <input
                id="ref-url"
                data-testid="input-ref-url"
                className="neo-input"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://..."
              />
            </div>

            <div className="neo-field">
              <label className="neo-label" htmlFor="ref-access-date">
                Tanggal Akses (Opsional)
              </label>
              <input
                id="ref-access-date"
                className="neo-input"
                value={form.accessDate}
                onChange={(e) =>
                  setForm({ ...form, accessDate: e.target.value })
                }
                placeholder="3 Desember 2026"
              />
            </div>
          </div>

          <div className="neo-field">
            <label className="neo-label" htmlFor="ref-desc">
              Catatan / Deskripsi Singkat (Opsional)
            </label>
            <input
              id="ref-desc"
              className="neo-input"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Konteks penggunaan data pada artikel ini"
            />
          </div>

          {formError && <div className="neo-text-danger">{formError}</div>}

          <div className="neo-row">
            <button
              type="submit"
              data-testid="btn-save-reference"
              className="neo-btn neo-btn-sm neo-btn-primary"
            >
              {editingId ? 'Simpan Perubahan' : 'Tambahkan ke Daftar'}
            </button>
          </div>
        </form>
      )}

      {/* Search Bar */}
      {references.length > 0 && (
        <div className="neo-search-inline">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            className="neo-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari referensi berdasarkan judul, penulis, atau DOI..."
            aria-label="Cari referensi"
          />
        </div>
      )}

      {/* Reference List */}
      {filtered.length === 0 ? (
        <p className="neo-field-help" style={{ margin: 0 }}>
          {references.length === 0
            ? 'Belum ada referensi. Klik "Tambah Referensi" untuk menambahkan sumber ilmiah atau pedoman resmi.'
            : 'Tidak ada referensi yang cocok dengan pencarian.'}
        </p>
      ) : (
        <div className="neo-ref-list">
          {filtered.map(({ ref, index }) => {
            const parts = formatReferenceParts(ref, index, citationStyle);
            const issues = validateReference(ref);
            const doiUrl = buildDoiUrl(ref.doi);

            return (
              <div
                key={ref.id}
                className="neo-ref-card"
                data-testid={`reference-item-${index}`}
              >
                <div className="neo-ref-main">
                  <span className="neo-ref-num">{parts.prefix}</span>
                  <div className="neo-ref-content">
                    <div className="neo-ref-formatted">
                      <span>{parts.lead} </span>
                      <em>{parts.title}.</em>{' '}
                      {parts.tail && <span>{parts.tail}</span>}
                    </div>
                    <div className="neo-ref-meta-links">
                      <span className="neo-badge neo-badge-neutral">
                        {ref.sourceType}
                      </span>
                      {doiUrl && (
                        <a
                          href={doiUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="neo-ref-link"
                        >
                          DOI: {ref.doi} <ExternalLink size={11} />
                        </a>
                      )}
                      {parts.linkUrl && !doiUrl && (
                        <a
                          href={parts.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="neo-ref-link"
                        >
                          Tautan Sumber <ExternalLink size={11} />
                        </a>
                      )}
                      {issues.length > 0 && (
                        <span className="neo-ref-warn" title={issues.join(' ')}>
                          <AlertTriangle size={12} /> Metadata belum lengkap
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="neo-ref-actions">
                  <button
                    type="button"
                    data-testid={`btn-insert-citation-${index}`}
                    className="neo-btn neo-btn-sm neo-btn-lime"
                    onClick={() => onInsertCitation(index)}
                    title={`Sisipkan [${index}] ke posisi kursor`}
                  >
                    Sisipkan [{index}]
                  </button>
                  <button
                    type="button"
                    className="neo-btn neo-btn-sm"
                    disabled={index === 1}
                    onClick={() => moveReference(index - 1, -1)}
                    aria-label={`Naikkan referensi ${index}`}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="neo-btn neo-btn-sm"
                    disabled={index === references.length}
                    onClick={() => moveReference(index - 1, 1)}
                    aria-label={`Turunkan referensi ${index}`}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="neo-btn neo-btn-sm"
                    onClick={() => startEdit(ref)}
                    aria-label={`Edit referensi ${index}`}
                  >
                    <Edit3 size={13} />
                  </button>
                  <button
                    type="button"
                    data-testid={`btn-delete-reference-${index}`}
                    className="neo-btn neo-btn-sm neo-btn-danger"
                    onClick={() => deleteReference(ref.id)}
                    aria-label={`Hapus referensi ${index}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
