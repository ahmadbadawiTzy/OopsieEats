import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Download,
  PenLine,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { validateAtwater } from '../core/atwater';
import {
  buildSafeCsv,
  parseFoodImportPayload,
} from '../core/security';
import {
  FOOD_CATEGORY_PRESETS,
  YOLO_FOOD_CLASSES,
} from '../core/yoloClasses';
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
import { UpsertFoodInput } from '../services/cmsRepository';
import { CmsFoodRecord } from '../types/models';

const PAGE_SIZE = 15;

interface FoodFormState {
  id?: string;
  name: string;
  name_en: string;
  category: string;
  yolo_class: string;
  calories_per_100g: string;
  protein_per_100g: string;
  carbs_per_100g: string;
  fat_per_100g: string;
  serving_size_g: string;
  source: string;
  is_active: boolean;
}

const EMPTY_FORM: FoodFormState = {
  id: undefined,
  name: '',
  name_en: '',
  category: FOOD_CATEGORY_PRESETS[0],
  yolo_class: '',
  calories_per_100g: '',
  protein_per_100g: '',
  carbs_per_100g: '',
  fat_per_100g: '',
  serving_size_g: '100',
  source: 'Manual CMS',
  is_active: true,
};

type QualityFilter = 'all' | 'active' | 'inactive' | 'unmapped_yolo' | 'high_deviation';

export const FoodsPage: React.FC = () => {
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

  const [foods, setFoods] = useState<CmsFoodRecord[]>([]);
  const [maxDeviation, setMaxDeviation] = useState<number>(30);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FoodFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>('all');
  const [page, setPage] = useState(1);

  const [deleteTarget, setDeleteTarget] = useState<CmsFoodRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (
      moduleFilter === 'active' ||
      moduleFilter === 'inactive' ||
      moduleFilter === 'unmapped_yolo' ||
      moduleFilter === 'high_deviation' ||
      moduleFilter === 'all'
    ) {
      setQualityFilter(moduleFilter);
      setPage(1);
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
      const [foodList, config] = await Promise.all([
        service.listFoods(actor),
        service.getSystemConfig(actor).catch(() => null),
      ]);
      setFoods(foodList);
      if (config && typeof config.atwater_max_deviation_percent === 'number') {
        setMaxDeviation(config.atwater_max_deviation_percent);
      }
    } catch (err) {
      handleServiceError(err);
    } finally {
      setLoading(false);
    }
  }, [actor, service, handleServiceError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const parsedFormNumbers = useMemo(() => {
    const calories = Number(form.calories_per_100g);
    const protein = Number(form.protein_per_100g);
    const carbs = Number(form.carbs_per_100g);
    const fat = Number(form.fat_per_100g);
    const hasAnyNumber =
      form.calories_per_100g.trim() !== '' ||
      form.protein_per_100g.trim() !== '' ||
      form.carbs_per_100g.trim() !== '' ||
      form.fat_per_100g.trim() !== '';
    return {
      hasAnyNumber,
      calories: Number.isFinite(calories) ? calories : 0,
      protein: Number.isFinite(protein) ? protein : 0,
      carbs: Number.isFinite(carbs) ? carbs : 0,
      fat: Number.isFinite(fat) ? fat : 0,
    };
  }, [form.calories_per_100g, form.protein_per_100g, form.carbs_per_100g, form.fat_per_100g]);

  const atwaterPreview = useMemo(() => {
    if (!parsedFormNumbers.hasAnyNumber) return null;
    return validateAtwater(
      {
        calories_per_100g: parsedFormNumbers.calories,
        protein_per_100g: parsedFormNumbers.protein,
        carbs_per_100g: parsedFormNumbers.carbs,
        fat_per_100g: parsedFormNumbers.fat,
      },
      maxDeviation,
    );
  }, [parsedFormNumbers, maxDeviation]);

  const duplicateWarning = useMemo(() => {
    const cleanName = form.name.trim().toLowerCase();
    const cleanYolo = form.yolo_class.trim().toLowerCase();
    const sameName = cleanName
      ? foods.find((f) => f.id !== form.id && f.name.trim().toLowerCase() === cleanName)
      : undefined;
    const sameYolo = cleanYolo
      ? foods.find((f) => f.id !== form.id && f.yolo_class.trim().toLowerCase() === cleanYolo)
      : undefined;
    if (sameName) {
      return `Sudah ada item dengan nama serupa ("${sameName.name}"). Pastikan tidak membuat entri ganda.`;
    }
    if (sameYolo) {
      return `Kelas YOLO "${sameYolo.yolo_class}" sudah digunakan oleh "${sameYolo.name}".`;
    }
    return null;
  }, [foods, form.id, form.name, form.yolo_class]);

  const categories = useMemo(() => {
    const set = new Set<string>(FOOD_CATEGORY_PRESETS);
    foods.forEach((f) => {
      if (f.category) set.add(f.category);
    });
    return Array.from(set);
  }, [foods]);

  const filteredFoods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return foods.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (qualityFilter === 'active' && !f.is_active) return false;
      if (qualityFilter === 'inactive' && f.is_active) return false;
      if (qualityFilter === 'unmapped_yolo' && (!f.is_active || f.yolo_class.trim() !== '')) return false;
      if (qualityFilter === 'high_deviation' && validateAtwater(f, maxDeviation).isValid) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        (f.name_en ?? '').toLowerCase().includes(q) ||
        f.yolo_class.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        (f.source ?? '').toLowerCase().includes(q)
      );
    });
  }, [foods, search, categoryFilter, qualityFilter, maxDeviation]);

  const totalPages = Math.max(1, Math.ceil(filteredFoods.length / PAGE_SIZE));
  const pagedFoods = useMemo(
    () => filteredFoods.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredFoods, page],
  );

  const importPreview = useMemo(() => {
    if (!importText.trim()) return null;
    return parseFoodImportPayload(importText, foods, maxDeviation);
  }, [importText, foods, maxDeviation]);

  const validImportRows = useMemo(
    () => (importPreview?.rows ?? []).filter((row) => row.status === 'valid'),
    [importPreview],
  );

  if (!actor) return null;

  const canWrite = checkPermission('foods:write');
  const canDelete = checkPermission('foods:delete');

  const updateFormField = <K extends keyof FoodFormState>(key: K, value: FoodFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
    setFormError(null);
  };

  const resetForm = () => {
    setFormOpen(false);
    setForm(EMPTY_FORM);
    setFormError(null);
    setIsDirty(false);
  };

  const startEdit = (food: CmsFoodRecord) => {
    setFormOpen(true);
    setForm({
      id: food.id,
      name: food.name,
      name_en: food.name_en ?? '',
      category: food.category || FOOD_CATEGORY_PRESETS[0],
      yolo_class: food.yolo_class,
      calories_per_100g: String(food.calories_per_100g),
      protein_per_100g: String(food.protein_per_100g),
      carbs_per_100g: String(food.carbs_per_100g),
      fat_per_100g: String(food.fat_per_100g),
      serving_size_g: food.serving_size_g ? String(food.serving_size_g) : '100',
      source: food.source ?? 'Manual CMS',
      is_active: food.is_active,
    });
    setFormError(null);
    setIsDirty(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('Nama makanan (ID) wajib diisi.');
      return;
    }

    const payload: UpsertFoodInput = {
      id: form.id,
      name: form.name.trim(),
      name_en: form.name_en.trim() || undefined,
      category: form.category.trim() || FOOD_CATEGORY_PRESETS[0],
      yolo_class: form.yolo_class.trim(),
      calories_per_100g: parsedFormNumbers.calories,
      protein_per_100g: parsedFormNumbers.protein,
      carbs_per_100g: parsedFormNumbers.carbs,
      fat_per_100g: parsedFormNumbers.fat,
      serving_size_g: Number(form.serving_size_g) > 0 ? Number(form.serving_size_g) : undefined,
      source: form.source.trim() || 'Manual CMS',
      is_active: form.is_active,
    };

    setSaving(true);
    try {
      await service.upsertFood(actor, payload);
      showToast('success', form.id ? `Perubahan "${payload.name}" disimpan.` : `Makanan "${payload.name}" ditambahkan.`);
      resetForm();
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan data makanan.';
      setFormError(msg);
      handleServiceError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (food: CmsFoodRecord) => {
    try {
      await service.toggleFoodActive(
        actor,
        food.id,
        !food.is_active,
        food.is_active ? 'Dinonaktifkan dari CMS' : undefined,
      );
      showToast(
        'success',
        food.is_active
          ? `"${food.name}" dinonaktifkan dari aplikasi mobile.`
          : `"${food.name}" diaktifkan kembali.`,
      );
      await loadData();
    } catch (err) {
      handleServiceError(err);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await service.deleteFood(actor, deleteTarget.id);
      showToast('success', `Makanan "${deleteTarget.name}" dihapus permanen.`);
      if (form.id === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      handleServiceError(err);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'id',
      'name',
      'name_en',
      'category',
      'yolo_class',
      'calories_per_100g',
      'protein_per_100g',
      'carbs_per_100g',
      'fat_per_100g',
      'serving_size_g',
      'source',
      'is_active',
    ];
    const rows = filteredFoods.map((f) => [
      f.id,
      f.name,
      f.name_en ?? '',
      f.category,
      f.yolo_class,
      f.calories_per_100g,
      f.protein_per_100g,
      f.carbs_per_100g,
      f.fat_per_100g,
      f.serving_size_g ?? '',
      f.source ?? '',
      f.is_active ? 'true' : 'false',
    ]);
    const csv = buildSafeCsv(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oopsieeats-foods-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', `${filteredFoods.length} item makanan diekspor ke CSV.`);
  };

  const handleRunBulkImport = async () => {
    if (validImportRows.length === 0) return;
    setImporting(true);
    try {
      const items: UpsertFoodInput[] = validImportRows.map((r) => ({
        name: r.data.name,
        name_en: r.data.name_en,
        category: r.data.category,
        yolo_class: r.data.yolo_class,
        calories_per_100g: r.data.calories_per_100g,
        protein_per_100g: r.data.protein_per_100g,
        carbs_per_100g: r.data.carbs_per_100g,
        fat_per_100g: r.data.fat_per_100g,
        serving_size_g: r.data.serving_size_g,
        source: r.data.source ?? 'Impor Massal CMS',
        is_active: r.data.is_active ?? true,
      }));
      const result = await service.bulkUpsertFoods(actor, items);
      showToast(
        result.failed > 0 ? 'warning' : 'success',
        `Impor selesai: ${result.imported} berhasil${result.failed > 0 ? `, ${result.failed} gagal` : ''}.`,
      );
      setShowImportModal(false);
      setImportText('');
      await loadData();
    } catch (err) {
      handleServiceError(err);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="neo-stack">
      <PageHeader
        title="Katalog Makanan"
        subtitle={`Kelola nutrisi per 100g dan pemetaan 29 kelas YOLO. Toleransi Atwater aktif: ${maxDeviation}%.`}
        actions={!formOpen && (
          <>
            {canWrite && (
              <button
                type="button"
                className="neo-btn neo-btn-lime"
                onClick={() => setFormOpen(true)}
              >
                <Plus size={16} aria-hidden="true" />
                <span>Tambah Makanan</span>
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                className="neo-btn neo-btn-sm neo-btn-hazard"
                onClick={() => setShowImportModal(true)}
              >
                <Upload size={15} aria-hidden="true" />
                <span>Impor Massal</span>
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                className="neo-btn neo-btn-sm"
                onClick={handleExportCsv}
                disabled={filteredFoods.length === 0}
              >
                <Download size={15} aria-hidden="true" />
                <span>Ekspor CSV</span>
              </button>
            )}
          </>
        )}
      />

      {/* Food Editor Form */}
      {canWrite && formOpen && (
        <section className="neo-card" aria-label="Formulir Data Makanan">
          <div className="neo-row-between" style={{ marginBottom: 14 }}>
            <h2 className="neo-section-title" style={{ margin: 0 }}>
              {form.id ? `Edit Makanan: ${form.name}` : 'Tambah Makanan Baru'}
            </h2>

          </div>

          <form className="neo-stack" onSubmit={(e) => void handleSave(e)}>
            {formError && <InlineAlert tone="error">{formError}</InlineAlert>}
            {duplicateWarning && (
              <InlineAlert tone="warning" title="Potensi duplikat terdeteksi">
                {duplicateWarning}
              </InlineAlert>
            )}

            <div className="neo-grid-2">
              <div className="neo-field">
                <label className="neo-label" htmlFor="food-name">
                  Nama Makanan (ID)
                </label>
                <input
                  id="food-name"
                  className="neo-input"
                  value={form.name}
                  onChange={(e) => updateFormField('name', e.target.value)}
                  placeholder="Contoh: Rendang Sapi"
                  required
                />
              </div>

              <div className="neo-field">
                <label className="neo-label" htmlFor="food-name-en">
                  Nama Inggris (Opsional)
                </label>
                <input
                  id="food-name-en"
                  className="neo-input"
                  value={form.name_en}
                  onChange={(e) => updateFormField('name_en', e.target.value)}
                  placeholder="Contoh: Beef Rendang"
                />
              </div>

              <div className="neo-field">
                <label className="neo-label" htmlFor="food-category">
                  Kategori
                </label>
                <select
                  id="food-category"
                  className="neo-select"
                  value={form.category}
                  onChange={(e) => updateFormField('category', e.target.value)}
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="neo-field">
                <label className="neo-label" htmlFor="food-yolo">
                  Kelas Deteksi YOLO (29 Kelas Resmi)
                </label>
                <select
                  id="food-yolo"
                  className="neo-select"
                  value={form.yolo_class}
                  onChange={(e) => updateFormField('yolo_class', e.target.value)}
                >
                  <option value="">— Belum dipetakan ke kamera YOLO —</option>
                  {YOLO_FOOD_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
                <FieldHelp>
                  Digunakan aplikasi mobile untuk mencocokkan hasil pindai kamera secara otomatis.
                </FieldHelp>
              </div>
            </div>

            <div className="neo-grid-4">
              <div className="neo-field">
                <label className="neo-label" htmlFor="food-cal">
                  Kalori (kkal / 100g)
                </label>
                <input
                  id="food-cal"
                  data-testid="input-food-calories"
                  type="number"
                  step="0.1"
                  min="0"
                  max="5000"
                  className="neo-input"
                  value={form.calories_per_100g}
                  onChange={(e) => updateFormField('calories_per_100g', e.target.value)}
                  placeholder="0"
                  required
                />
              </div>
              <div className="neo-field">
                <label className="neo-label" htmlFor="food-protein">
                  Protein (g)
                </label>
                <input
                  id="food-protein"
                  type="number"
                  step="0.1"
                  min="0"
                  max="500"
                  className="neo-input"
                  value={form.protein_per_100g}
                  onChange={(e) => updateFormField('protein_per_100g', e.target.value)}
                  placeholder="0"
                  required
                />
              </div>
              <div className="neo-field">
                <label className="neo-label" htmlFor="food-carbs">
                  Karbohidrat (g)
                </label>
                <input
                  id="food-carbs"
                  type="number"
                  step="0.1"
                  min="0"
                  max="500"
                  className="neo-input"
                  value={form.carbs_per_100g}
                  onChange={(e) => updateFormField('carbs_per_100g', e.target.value)}
                  placeholder="0"
                  required
                />
              </div>
              <div className="neo-field">
                <label className="neo-label" htmlFor="food-fat">
                  Lemak (g)
                </label>
                <input
                  id="food-fat"
                  type="number"
                  step="0.1"
                  min="0"
                  max="500"
                  className="neo-input"
                  value={form.fat_per_100g}
                  onChange={(e) => updateFormField('fat_per_100g', e.target.value)}
                  placeholder="0"
                  required
                />
              </div>
            </div>

            <div className="neo-grid-2">
              <div className="neo-field">
                <label className="neo-label" htmlFor="food-serving">
                  Ukuran Porsi Standar (gram)
                </label>
                <input
                  id="food-serving"
                  type="number"
                  min="1"
                  max="10000"
                  className="neo-input"
                  value={form.serving_size_g}
                  onChange={(e) => updateFormField('serving_size_g', e.target.value)}
                />
              </div>
              <div className="neo-field">
                <label className="neo-label" htmlFor="food-source">
                  Sumber Referensi Gizi
                </label>
                <input
                  id="food-source"
                  className="neo-input"
                  value={form.source}
                  onChange={(e) => updateFormField('source', e.target.value)}
                  placeholder="Contoh: TKPI 2020 / USDA / Manual CMS"
                />
              </div>
            </div>

            {/* Transparent Atwater Preview */}
            <div data-testid="atwater-preview">
              <InlineAlert
                tone={!atwaterPreview || atwaterPreview.isValid ? 'success' : 'error'}
                title={
                  <span data-testid="atwater-status-badge">
                    {!atwaterPreview
                      ? `Atwater Valid (Siap hitung — batas toleransi ${maxDeviation}%)`
                      : atwaterPreview.isValid
                        ? `Atwater Valid (Deviasi ${atwaterPreview.deviationPercent.toFixed(1)}% ≤ ${maxDeviation}%)`
                        : `Atwater Tidak Valid (Deviasi ${atwaterPreview.deviationPercent.toFixed(1)}% > ${maxDeviation}%)`}
                  </span> as unknown as string
                }
              >
                {atwaterPreview ? (
                  <>
                    Estimasi Atwater: <strong>{atwaterPreview.expectedCalories.toFixed(1)} kkal</strong>{' '}
                    (4×P + 4×K + 9×L) dibandingkan input <strong>{parsedFormNumbers.calories} kkal</strong>.
                    Aplikasi mobile memvalidasi batas 30% saat kalkulasi gizi.
                  </>
                ) : (
                  <>
                    Masukkan kalori dan makronutrisi per 100g untuk melihat perhitungan Atwater (4×P + 4×K + 9×L).
                  </>
                )}
              </InlineAlert>
            </div>

            <div className="neo-row-between">
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => updateFormField('is_active', e.target.checked)}
                />
                <span>Aktif dan tampil di aplikasi mobile</span>
              </label>

              <div className="neo-row">
                <button type="button" className="neo-btn" onClick={resetForm} disabled={saving}>
                  Batal
                </button>
                <button
                  type="submit"
                  data-testid="btn-save-food"
                  className="neo-btn neo-btn-lime"
                  disabled={saving || (atwaterPreview !== null && !atwaterPreview.isValid)}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>{saving ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Simpan Makanan'}</span>
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Filter Bar & Catalog Table */}
      {!formOpen && (
      <section className="neo-card neo-stack" aria-label="Daftar Katalog Makanan">
        <div className="neo-filter-bar">
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="food-search" className="sr-only">
              Cari makanan
            </label>
            <input
              id="food-search"
              type="search"
              className="neo-input"
              placeholder="Cari nama makanan, kelas YOLO, atau sumber..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <select
            aria-label="Filter kategori makanan"
            className="neo-select"
            style={{ width: 'auto', minWidth: 180 }}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter status kualitas makanan"
            className="neo-select"
            style={{ width: 'auto', minWidth: 200 }}
            value={qualityFilter}
            onChange={(e) => {
              setQualityFilter(e.target.value as QualityFilter);
              setPage(1);
            }}
          >
            <option value="all">Semua Status ({foods.length})</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            <option value="unmapped_yolo">Belum Peta YOLO</option>
            <option value="high_deviation">Deviasi Atwater Tinggi</option>
          </select>
        </div>

        {loading ? (
          <div className="neo-stack-sm">
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </div>
        ) : pagedFoods.length === 0 ? (
          <EmptyState
            title="Tidak ada makanan yang cocok"
            description="Ubah kata kunci pencarian atau reset filter untuk melihat seluruh katalog makanan."
            actionLabel="Reset Filter"
            onAction={() => {
              setSearch('');
              setCategoryFilter('all');
              setQualityFilter('all');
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
                    <th>Makanan</th>
                    <th>Kategori & YOLO</th>
                    <th>Energi / 100g</th>
                    <th>Makro (P / K / L)</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedFoods.map((food) => {
                    const check = validateAtwater(food, maxDeviation);
                    return (
                      <tr key={food.id} data-testid={`food-row-${food.id}`}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{food.name}</div>
                          {food.name_en && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--neo-ink-secondary)' }}>
                              {food.name_en}
                            </div>
                          )}
                          <div style={{ fontSize: '0.75rem', color: 'var(--neo-ink-muted)' }}>
                            {food.source ?? 'Manual CMS'}
                            {food.serving_size_g ? ` · Porsi ${food.serving_size_g}g` : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{food.category}</div>
                          {food.yolo_class ? (
                            <span className="neo-badge neo-badge-recess neo-mono" style={{ marginTop: 4 }}>
                              {food.yolo_class}
                            </span>
                          ) : (
                            <span className="neo-badge neo-badge-hazard" style={{ marginTop: 4 }}>
                              Belum peta YOLO
                            </span>
                          )}
                        </td>
                        <td className="tabular-nums">
                          <div style={{ fontWeight: 700 }}>{food.calories_per_100g} kkal</div>
                          {!check.isValid && (
                            <span className="neo-badge neo-badge-alert" style={{ marginTop: 4 }}>
                              Deviasi {check.deviationPercent.toFixed(0)}%
                            </span>
                          )}
                        </td>
                        <td className="tabular-nums" style={{ fontSize: '0.84rem' }}>
                          P {food.protein_per_100g}g · K {food.carbs_per_100g}g · L {food.fat_per_100g}g
                        </td>
                        <td>
                          <span
                            className={`neo-badge ${food.is_active ? 'neo-badge-green' : 'neo-badge-recess'}`}
                          >
                            {food.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td>
                          <div className="neo-row">
                            {canWrite && (
                              <>
                                <button
                                  type="button"
                                  className="neo-btn neo-btn-sm"
                                  onClick={() => startEdit(food)}
                                >
                                  <PenLine size={14} aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  className="neo-btn neo-btn-sm neo-btn-hazard"
                                  onClick={() => void handleToggleActive(food)}
                                >
                                  <Archive size={14} aria-hidden="true" />
                                  <span>{food.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                                </button>
                              </>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                data-testid={`btn-delete-food-${food.id}`}
                                className="neo-btn neo-btn-sm neo-btn-alert"
                                onClick={() => setDeleteTarget(food)}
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
            <div className="neo-mobile-cards" aria-label="Daftar Makanan Mobile">
              {pagedFoods.map((food) => {
                const check = validateAtwater(food, maxDeviation);
                return (
                  <article key={`m-${food.id}`} className="neo-mobile-card-item">
                    <div className="neo-mobile-card-head">
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }}>{food.name}</div>
                        <div className="neo-muted-sm">
                          {food.category} · <strong className="tabular-nums">{food.calories_per_100g} kkal/100g</strong>
                        </div>
                      </div>
                      <span className={`neo-badge ${food.is_active ? 'neo-badge-green' : 'neo-badge-recess'}`}>
                        {food.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <div className="neo-mobile-card-meta tabular-nums">
                      <span>P {food.protein_per_100g}g · K {food.carbs_per_100g}g · L {food.fat_per_100g}g</span>
                      {food.yolo_class ? (
                        <span className="neo-badge neo-badge-recess neo-mono">{food.yolo_class}</span>
                      ) : (
                        <span className="neo-badge neo-badge-hazard">Belum peta YOLO</span>
                      )}
                      {!check.isValid && (
                        <span className="neo-badge neo-badge-alert">
                          Deviasi {check.deviationPercent.toFixed(0)}%
                        </span>
                      )}
                    </div>
                    <div className="neo-mobile-card-actions">
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm"
                            onClick={() => startEdit(food)}
                          >
                            <PenLine size={14} aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            className="neo-btn neo-btn-sm neo-btn-hazard"
                            onClick={() => void handleToggleActive(food)}
                          >
                            <Archive size={14} aria-hidden="true" />
                            <span>{food.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className="neo-btn neo-btn-sm neo-btn-alert"
                          onClick={() => setDeleteTarget(food)}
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

            {totalPages > 1 && (
              <div className="neo-row-between">
                <span className="neo-help" style={{ margin: 0 }}>
                  Menampilkan {(page - 1) * PAGE_SIZE + 1}–
                  {Math.min(page * PAGE_SIZE, filteredFoods.length)} dari {filteredFoods.length} item
                </span>
                <div className="neo-row">
                  <button
                    type="button"
                    className="neo-btn neo-btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Sebelumnya
                  </button>
                  <span className="tabular-nums" style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                    Halaman {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    className="neo-btn neo-btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
      )}

      {/* Permanent Delete Confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus Makanan Permanen"
        message={`Hapus "${deleteTarget?.name ?? ''}" secara permanen dari katalog? Jika hanya ingin menyembunyikan dari aplikasi mobile, gunakan tombol Nonaktifkan.`}
        confirmLabel="Ya, Hapus Permanen"
        tone="danger"
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Bulk CSV/JSON Import Modal */}
      <NeoModal
        open={showImportModal}
        title="Impor Massal Katalog Makanan"
        subtitle="Tempel data CSV (dengan header) atau array JSON. Setiap baris divalidasi otomatis dengan rumus Atwater sebelum disimpan."
        onClose={() => setShowImportModal(false)}
        closeDisabled={importing}
        size="lg"
      >
        <div className="neo-stack">
          <div className="neo-field">
            <label className="neo-label" htmlFor="bulk-import-textarea">
              Tempel data CSV atau JSON
            </label>
            <textarea
              id="bulk-import-textarea"
              className="neo-textarea neo-mono"
              rows={6}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="name,category,yolo_class,calories_per_100g,protein_per_100g,carbs_per_100g,fat_per_100g&#10;Tahu Bacem,Protein Nabati,tahu_goreng,150,12,8,8"
            />
          </div>

          {importPreview?.parseError && (
            <InlineAlert tone="error">{importPreview.parseError}</InlineAlert>
          )}

          {importPreview && importPreview.rows.length > 0 && (
            <div className="neo-stack-sm">
              <InlineAlert
                tone={validImportRows.length > 0 ? 'info' : 'error'}
                title={`${validImportRows.length} baris siap diimpor dari ${importPreview.rows.length} baris`}
              >
                Baris yang duplikat atau gagal validasi Atwater akan dilewati otomatis.
              </InlineAlert>
              <div className="neo-table-wrap" style={{ maxHeight: 220, overflowY: 'auto' }}>
                <table className="neo-table">
                  <thead>
                    <tr>
                      <th>Baris</th>
                      <th>Nama</th>
                      <th>Kalori</th>
                      <th>Validasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importPreview.rows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td>{row.rowNumber}</td>
                        <td>{row.data.name || '—'}</td>
                        <td className="tabular-nums">{row.data.calories_per_100g} kkal</td>
                        <td>
                          {row.status === 'invalid' ? (
                            <span className="neo-badge neo-badge-alert">{row.reason}</span>
                          ) : row.status === 'duplicate' ? (
                            <span className="neo-badge neo-badge-hazard">{row.reason}</span>
                          ) : (
                            <span className="neo-badge neo-badge-green">Valid</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="neo-row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="neo-btn"
              onClick={() => setShowImportModal(false)}
              disabled={importing}
            >
              Batal
            </button>
            <button
              type="button"
              className="neo-btn neo-btn-lime"
              disabled={importing || validImportRows.length === 0}
              onClick={() => void handleRunBulkImport()}
            >
              {importing ? 'Mengimpor...' : `Impor ${validImportRows.length} Makanan`}
            </button>
          </div>
        </div>
      </NeoModal>
    </div>
  );
};
